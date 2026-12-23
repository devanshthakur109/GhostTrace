import test from 'node:test'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi } from '../api.ts'
import { openDatabase } from '../db.ts'
import type { SessionPage, SessionFile } from '../../shared/sessions.ts'
import type { Analytics } from '../../shared/analytics.ts'
import type { ManagedGroup } from '../../shared/management.ts'
import type { Measurement } from '../../shared/performance.ts'

test('session storage and ownership', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ghosttrace-store-'))
  async function serve() {
    const database = await openDatabase(dir)
    const server = createApi(database.probe, database.db).listen(0, '127.0.0.1')
    await once(server, 'listening')
    const addr = server.address()
    assert.ok(addr && typeof addr === 'object')
    return {
      db: database.db, base: 'http://127.0.0.1:' + addr.port,
      async close() {
        server.close()
        server.closeAllConnections()
        await database.close()
      },
    }
  }
  let app = await serve()
  t.after(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })
  function api(path: string, cookie: string, body?: object, method = body ? 'POST' : 'GET') {
    return fetch(app.base + '/api/' + path, {
      method, headers: { cookie, origin: app.base, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
  }
  async function account(email: string) {
    const response = await api('signup', '', { name: 'Test', email, password: 'demo-only-password' })
    return response.headers.get('set-cookie')!.split(';')[0]
  }
  const owner = await account('store@example.test')
  const other = await account('different@example.test')
  const { id: projectId } = await (await api('projects', owner, { name: 'Demo', origin: '', color: 'Lime' })).json() as {id:string}
  const now = Date.now()
  const file: SessionFile = {
    projectId, sessionId: randomUUID(), startedAt: now, durationMs: 10000, format: 'ghosttrace-demo-v1',
    events: Array.from({length: 231}, (_, i) => ({
      type: i === 0 ? 2 : 3, timestamp: now + i,
      data: i === 0 ? { node: { id: 1, type: 0, childNodes: [] } } : { source: 3, x: i, y: i+1 },
    })),
  }
  for (const index of [15,204]) {
    file.events[index] = {type:5,timestamp:now+index,data:{tag:'ghosttrace.issue.v1',payload:{
      kind:'Network',transport:'fetch',method:'POST',endpoint:'/api/demo/checkout',duration:112,status:503,
    }}}
  }
  const shipping={kind:'Request',transport:'fetch',method:'GET',endpoint:'/api/demo/shipping',duration:1000,status:200}
  file.events[4]={type:5,timestamp:now+4,data:{tag:'ghosttrace.timing.v1',payload:{kind:'Page',load:120,dom:98,ttfb:28,fcp:null}}}
  file.events[218]={type:5,timestamp:now+218,data:{tag:'ghosttrace.timing.v1',payload:shipping}}
  const part = (sequence: number) => ({
    ...file, sequence, batchId: file.sessionId + ':' + sequence, eventCount: file.events.length,
    events: file.events.slice(sequence * 200, (sequence + 1) * 200),
  })
  const send = (seq: number) => api('events/batch', owner, part(seq))
  const list = async (cookie = owner, params = '') => await (await api('sessions' + params, cookie)).json() as SessionPage
  const path = 'sessions/' + file.sessionId
  const managed = async (user=owner) => await (await api('issues',user)).json() as ManagedGroup[]
  const edit = {sessionId:file.sessionId,event:15,status:'In Progress',priority:'Critical',notes:'Check checkout and retry',revision:0}
  const patch = (body:object,cookie=owner)=>api('issues',cookie,body,'PATCH')
  const report = async (user=owner,query='') => await (await api('analytics'+query,user)).json() as Analytics
  const timings = async (user=owner,query='') => await (await api('performance'+query,user)).json() as Measurement[]
  await t.test('protects performance reports and rejects malformed or private timings',async()=>{
    assert.equal((await api('performance','')).status,401)
    assert.equal((await api('performance?days=2',owner)).status,400)
    assert.equal((await api('performance?project=invalid',owner)).status,400)
    for (const payload of [{...shipping,endpoint:'/api/private?token=1'},{...shipping,headers:{}},
      {...shipping,duration:-1},{...shipping,status:503},{kind:'Page',ttfb:22,dom:12,load:120,fcp:null}]) {
      const invalid=part(0)
      invalid.events[4]={type:5,timestamp:now+4,data:{tag:'ghosttrace.timing.v1',payload}}
      assert.equal((await api('events/batch',owner,invalid)).status,400)
    }
  })
  await t.test('requires authentication and bounded analytics filters',async () => {
    assert.equal((await api('analytics','')).status,401)
    assert.equal((await api('analytics?days=0',owner)).status,400)
    assert.equal((await api('analytics?project=invalid',owner)).status,400)
    assert.equal((await report(owner,'?days=90')).days.length,90)
  })

  await t.test('rejects raw messages, URLs or credentials in diagnostic payloads',async () => {
    for (const payload of [
      {kind:'JavaScript',name:'Error',frames:[],message:'unmasked'},
      {kind:'Console',name:'Error',frames:['https://untrusted.invalid/path'],message:null},
      {kind:'Network',transport:'fetch',method:'POST',endpoint:'/api/demo/checkout',duration:112,status:503,headers:{secret:'example'}},
    ]) {
      const invalid=part(0)
      invalid.events[15]={type:5,timestamp:now,data:{tag:'ghosttrace.issue.v1',payload}}
      assert.equal((await api('events/batch',owner,invalid)).status,400)
    }
  })

  await t.test('protects uploads, validates shape and rejects out of order batches', async () => {
    assert.equal((await api('events/batch', '', part(0))).status, 401)
    assert.equal((await api('events/batch', other, part(0))).status, 404)
    assert.equal((await send(1)).status, 409)
    assert.equal((await api('events/batch', owner, { ...part(0), batchId: 'invalid' })).status, 400)
    const unsafe = part(0)
    unsafe.events[2] = { type: 3, timestamp: now, data: { source: 5, text: 'unmasked demo' } }
    assert.equal((await api('events/batch', owner, unsafe)).status, 400)
    assert.equal((await list()).total, 0)
  })
  await t.test('persists partial batches but never lists them and detects conflicting retries', async () => {
    assert.equal((await send(0)).status, 201)
    assert.equal((await send(0)).status, 200)
    assert.equal((await list()).total, 0)
    assert.equal((await api(path, owner)).status, 404)
    assert.equal((await report()).sessions,0)
    assert.deepEqual(await timings(),[])
    assert.equal((await managed()).length,0)
    assert.equal((await patch(edit)).status,404)
    const conflict = part(0)
    conflict.events[1] = { type: 3, timestamp: now, data: { source: 3, x: 99 } }
    assert.equal((await api('events/batch', owner, conflict)).status, 409)
  })
  await t.test('resumes after reopening disk storage and commits final batch once', async () => {
    await app.close()
    app = await serve()
    const responses = await Promise.all([send(1), send(1)])
    assert.deepEqual(responses.map(r => r.status).sort(), [200,201])
    const result = await list()
    assert.equal(result.total, 1)
    assert.equal(result.events, 231)
    assert.equal(result.rows[0].batchCount, 2)
    assert.equal(result.rows[0].issueCount, 2)
    assert.equal((await list(owner,'?issues=1')).total,1)
    assert.equal((await list(other,'?issues=1')).total,0)
    assert.ok(result.stored > 0 && result.stored < result.original)
    assert.equal((await list(owner, '?format=ghosttrace-sdk-v1')).total, 0)
    assert.equal((await list(owner, '?project=' + projectId)).total, 1)
    assert.equal((await list(owner, '?page=2')).rows.length, 0)
    assert.equal((await list(other)).total, 0)
  })
  await t.test('links completed timings and failures to their original offsets only for the owner',async()=>{
    const data=await timings(owner,'?days=30&project='+projectId)
    assert.deepEqual(data.map(x=>x.event).sort((a,b)=>a-b),[4,15,204,218])
    assert.deepEqual(data.find(x=>x.event===218)?.metric,shipping)
    assert.equal(data.filter(x=>x.metric.kind==='Request' && x.metric.status===503).length,2)
    assert.deepEqual(await timings(other,'?project='+projectId),[])
    assert.deepEqual(await timings(owner,'?project='+randomUUID()),[])
  })
  await t.test('issue management rejects foreign, missing, invalid and anonymous edits',async()=>{
    assert.equal((await api('issues','')).status,401)
    assert.equal((await patch(edit,'')).status,401)
    assert.equal((await patch(edit,other)).status,404)
    assert.equal((await patch({...edit,event:14})).status,404)
    for (const invalid of [{priority:'urgent'},{status:'open'},{event:-1},{notes:123},{notes:'x'.repeat(2001)},{revision:-1}]) {
      assert.equal((await patch({...edit,...invalid})).status,400)
    }
    const group=(await managed())[0]
    assert.deepEqual(group.state,{status:'Open',priority:'Medium',revision:0,notes:'',updatedAt:null})
    assert.equal(group.events,2)
  })
  await t.test('saves one shared state across batches, rejects stale updates and isolates notes',async()=>{
    assert.equal((await patch(edit)).status,200)
    assert.equal((await patch({...edit,notes:'stale'})).status,409)
    assert.equal((await patch({...edit,event:204,status:'Resolved',revision:1})).status,200)
    assert.equal((await patch({...edit,revision:1})).status,409)
    assert.equal((await managed(other)).length,0)
    assert.ok(!JSON.stringify(await report()).includes(edit.notes))
    assert.ok(!JSON.stringify(await (await api(path,owner)).json()).includes(edit.notes))
  })
  await t.test('deduplicates retries and combines issues across saved batches without crossing accounts',async () => {
    const result = await report(owner,'?project='+projectId+'&days=30')
    assert.equal(result.days.length,30)
    assert.equal(result.groups.length,1)
    assert.equal(result.events,2)
    assert.equal(result.affected,1)
    assert.equal(result.groups[0].sessions[0].event,15)
    assert.equal(result.groups[0].sessions[0].count,2)
    assert.equal((await report(other,'?project='+projectId)).events,0)
    assert.equal((await report(owner,'?project='+randomUUID())).sessions,0)
    // Simulate a Phase 7 library during the next restart.
    await app.db.exec('ALTER TABLE recording_batches DROP COLUMN issue_index')
  })
  await t.test('reads the complete original in order after restart, restricts deletion and cleans up bytes', async () => {
    await app.close()
    app = await serve()
    assert.deepEqual(await (await api(path, owner)).json(), file)
    assert.equal((await report()).events,2)
    assert.equal((await timings()).length,4)
    const {state}=(await managed())[0]
    assert.equal(state.revision,2)
    assert.equal(state.status,'Resolved')
    assert.equal(state.priority,'Critical')
    assert.equal(state.notes,edit.notes)
    assert.ok(state.updatedAt)
    assert.equal((await patch({...edit,revision:2,status:'Open',notes:''})).status,200)
    assert.equal((await managed())[0].state.notes,'')
    const detail = await (await api(path + '?details=1', owner)).json() as {file:unknown;meta:{sessionId:string}}
    assert.deepEqual(detail.file, file)
    assert.equal(detail.meta.sessionId, file.sessionId)
    assert.equal((await api(path + '?details=1', other)).status, 404)
    assert.equal((await api(path, other)).status, 404)
    assert.equal((await api(path, other, {}, 'DELETE')).status, 404)
    await api('projects/' + projectId, owner, { archived: true }, 'PATCH')
    assert.equal((await send(0)).status, 409)
    assert.equal((await api(path, owner)).status, 200)
    assert.equal((await api(path, owner, {}, 'DELETE')).status, 200)
    assert.equal((await report()).events,0)
    assert.deepEqual(await timings(),[])
    assert.equal((await managed()).length,0)
    assert.equal((await list()).total, 0)
    assert.equal((await app.db.query('SELECT seq FROM recording_batches')).rows.length, 0)
  })
})
