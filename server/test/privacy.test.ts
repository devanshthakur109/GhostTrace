import test from 'node:test'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApi } from '../api.ts'
import { openDatabase } from '../db.ts'
import { expireRecordings } from '../privacy.ts'
import type { Privacy, SavedPolicy } from '../../shared/privacy.ts'

test('privacy controls and automatic session retention',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ghosttrace-privacy-'))
  let database=await openDatabase(dir)
  const server=createApi(database.probe,database.db).listen(0,'127.0.0.1')
  await once(server,'listening')
  const addr=server.address()
  assert.ok(addr && typeof addr==='object')
  const base='http://127.0.0.1:'+addr.port
  t.after(async ()=>{
    server.close()
    server.closeAllConnections()
    await database.close()
    await rm(dir,{recursive:true,force:true})
  })
  function api(path:string,cookie:string,body?:object,origin=base) {
    return fetch(base+'/api/'+path,{
      method:!body?'GET':path.startsWith('privacy/')?'PATCH':'POST',
      headers:{cookie,origin,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,
    })
  }
  async function setup(email:string) {
    const signup=await api('signup','',{name:'Test',email,password:'temporary-test-password'})
    const cookie=signup.headers.get('set-cookie')!.split(';')[0]
    const project=await api('projects',cookie,{name:'Store',origin:'',color:'Lime'})
    const {id}=await project.json() as {id:string}
    return {cookie,id}
  }
  const {cookie,id}=await setup('privacy@example.test')
  const other=await setup('private@example.test')
  const route='privacy/'+id
  const read=async()=>await (await api(route,cookie)).json() as Privacy
  const defaults={revision:0,days:0,exclude:[]}
  const change={revision:0,days:7,exclude:['forms','diagnostics'],confirmedCount:3}
  const add=async(days:number,projectId=id,token=cookie)=>{
    const now=Date.now()-365*86400000
    const sessionId=randomUUID()
    const result=await api('events/batch',token,{sessionId,projectId,format:'ghosttrace-demo-v1',
      startedAt:now,durationMs:1,sequence:0,eventCount:1,batchId:sessionId+':0',
      events:[{type:2,timestamp:now,data:{node:{id:1,type:0,childNodes:[]}}}]})
    assert.equal(result.status,201)
    await database.db.query("UPDATE recordings SET saved_at=now()-$2::integer*interval '24 hours' WHERE id=$1",[sessionId,days])
    return sessionId
  }
  await t.test('defaults are opt-in and only the project owner can access settings',async()=>{
    assert.deepEqual(await read(),{...defaults,projectId:id,total:0,bytes:0,expired:{0:0,7:0,30:0,90:0}})
    for (const body of [undefined,change]) {
      assert.equal((await api(route,'',body)).status,401)
      assert.equal((await api(route,other.cookie,body)).status,404)
    }
    assert.equal((await api(route,cookie,change,'https://elsewhere.invalid')).status,403)
    for (const invalid of [{days:1},{days:'7'},{exclude:['input']},{exclude:['forms','forms']},{revision:null},{owner:other.id}]) {
      assert.equal((await api(route,cookie,{...defaults,...invalid})).status,400)
    }
  })
  const fresh=await add(0)
  const old=await add(100)
  await add(30)
  await add(7)
  const separate=await add(150,other.id,other.cookie)
  const pending=randomUUID()
  await database.db.query(`INSERT INTO recordings(id,project_id,format,started_ms,duration_ms,expected_events)
    VALUES($1,$2,'ghosttrace-sdk-v1',1,10,2)`,[pending,id])
  const exists=async (session:string)=>!!(await database.db.query('SELECT 1 FROM recordings WHERE id=$1',[session])).rows.length
  await t.test('preview uses server save time, excludes partial uploads and requires an accurate confirmation',async()=>{
    assert.equal(await expireRecordings(database.db),0)
    assert.deepEqual((await read()).expired,{0:0,7:3,30:2,90:1})
    for (const confirmedCount of [undefined,0,2,'3']) {
      assert.equal((await api(route,cookie,{...change,confirmedCount})).status,409)
    }
    assert.equal((await read()).total,4)
    assert.equal((await read()).revision,0)
  })
  await t.test('enable once, cascade to batches, reject stale changes and preserve other accounts',async()=>{
    const result=await api(route,cookie,change)
    assert.equal(result.status,200)
    const {policy,deleted}=await result.json() as SavedPolicy
    assert.equal(deleted,3)
    assert.equal(policy.revision,1)
    assert.deepEqual(policy.exclude,change.exclude)
    assert.equal(policy.total,1)
    assert.ok(policy.bytes>0)
    assert.equal((await api(route,cookie,defaults)).status,409)
    assert.ok(await exists(fresh))
    assert.ok(await exists(separate))
    assert.ok(await exists(pending))
    assert.ok(!await exists(old))
    assert.equal((await database.db.query('SELECT 1 FROM recording_batches WHERE recording_id=$1',[old])).rows.length,0)
  })
  await t.test('scheduled cleanup, turning off, re-enabling and startup cleanup work on disk',async()=>{
    await add(10)
    assert.equal(await expireRecordings(database.db),1)
    assert.equal(await expireRecordings(database.db),0)
    assert.equal((await api(route,cookie,{...defaults,revision:1})).status,200)
    const record=await add(10)
    assert.equal(await expireRecordings(database.db),0)
    assert.equal((await api(route,cookie,{...change,days:30,revision:2,confirmedCount:0})).status,200)
    await database.db.query("UPDATE recordings SET saved_at=now()-interval '31 days' WHERE id=$1",[record])
    await database.db.query("UPDATE projects SET archived=true WHERE id=$1",[id])
    await database.close()
    database=await openDatabase(dir)
    assert.ok(!await exists(record))
    assert.ok(await exists(fresh))
    assert.ok(await exists(separate))
    const saved=(await database.db.query<{days:number}>('SELECT retention_days AS days FROM projects WHERE id=$1',[id])).rows[0]
    assert.equal(saved.days,30)
  })
})
