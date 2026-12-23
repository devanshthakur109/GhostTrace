import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { openDatabase } from '../db.ts'
import { createApi } from '../api.ts'
import type { Workspace } from '../../shared/workspace.ts'

test('local workspace', async t => {
  const { db, probe, close } = await openDatabase('memory://')
  const server = createApi(probe, db).listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await close()
  })
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr === 'object')
  const base = 'http://127.0.0.1:' + addr.port
  const request = (path: string, data?: object, cookie = '', origin = base) =>
    fetch(base + '/api/' + path, {
      method: !data ? 'GET' : path.startsWith('projects/') ? 'PATCH' : 'POST',
      headers: { 'content-type': 'application/json', origin, cookie },
      body: data && JSON.stringify(data),
    })
  const cookieOf = (res: Response) => res.headers.get('set-cookie')!.split(';')[0]
  const workspace = async (cookie: string) => await (await request('workspace', undefined, cookie)).json() as Workspace
  const account = { name: 'Local Tester', email: 'TEST@example.test', password: 'demo-only-example-1' }
  const draft = { name: 'Shop', origin: 'https://example.test/', color: 'Lime' }
  let owner = ''
  let project = ''
  await t.test('keeps unknown routes separate and rejects unsigned changes, foreign origins and malformed signup', async () => {
    assert.equal((await request('unknown')).status, 404)
    assert.equal((await request('workspace')).status, 401)
    assert.equal((await request('projects', draft)).status, 401)
    assert.equal((await request('signup', account, '', 'https://example.test')).status, 403)
    assert.equal((await request('signup', { ...account, password: 'short' })).status, 400)
  })
  await t.test('signup creates a sanitized session and normalizes email', async () => {
    const signup = await request('signup', account)
    assert.equal(signup.status, 201)
    assert.match(signup.headers.get('set-cookie')!, /HttpOnly.*SameSite=Strict/i)
    owner = cookieOf(signup)
    const data = await workspace(owner)
    assert.deepEqual(Object.keys(data.user).sort(), ['email', 'id', 'name'])
    assert.equal(data.user.email, 'test@example.test')
    assert.equal((await request('signup', { ...account, email: data.user.email })).status, 409)
    const stored = (await db.query<{ password_hash: string; digest: string }>(
      'SELECT u.password_hash, s.digest FROM users u JOIN login_sessions s ON s.user_id=u.id'
    )).rows[0]
    assert.ok(!stored.password_hash.includes(account.password))
    assert.notEqual(stored.digest, owner.split('=')[1])
  })
  await t.test('validates site origins, deduplicates names and stores activity', async () => {
    for (const origin of ['javascript:alert(1)', 'https://demo.test/?private=1', 'https://name:password@demo.test']) {
      assert.equal((await request('projects', { ...draft, origin }, owner)).status, 400)
    }
    assert.equal((await request('projects', draft, owner)).status, 201)
    assert.equal((await request('projects', { ...draft, name: 'shop' }, owner)).status, 409)
    const data = await workspace(owner)
    assert.equal(data.projects[0].origin, 'https://example.test')
    assert.equal(data.events.length, 1)
    project = 'projects/' + data.projects[0].id
  })
  await t.test('a second owner cannot read or edit the first workspace', async () => {
    const other = cookieOf(await request('signup', { ...account, email: 'another@example.test' }))
    const data = await workspace(other)
    assert.deepEqual(data.projects, [])
    assert.deepEqual(data.events, [])
    assert.equal((await request(project, draft, other)).status, 404)
    assert.equal((await request(project, { archived: true }, other)).status, 404)
    assert.equal((await request('projects', draft, other)).status, 201)
  })
  await t.test('changes persist across logout and login, revoked and expired cookies fail', async () => {
    assert.equal((await request(project, { ...draft, name: 'Cart' }, owner)).status, 200)
    assert.equal((await request(project, { archived: true }, owner)).status, 200)
    assert.equal((await request(project, draft, owner)).status, 400)
    assert.equal((await request('logout', {}, owner)).status, 200)
    assert.equal((await request('workspace', undefined, owner)).status, 401)
    assert.equal((await request('login', { ...account, password: 'wrong-password' })).status, 401)
    const fresh = cookieOf(await request('login', account))
    const data = await workspace(fresh)
    assert.equal(data.projects[0].name, 'Cart')
    assert.equal(data.projects[0].archived, true)
    assert.equal((await request(project, { archived: false }, fresh)).status, 200)
    assert.deepEqual((await workspace(fresh)).events.map(e => e.action), ['restored', 'archived', 'updated', 'created'])
    await db.exec('UPDATE login_sessions SET expires_at=now()')
    assert.equal((await request('workspace', undefined, fresh)).status, 401)
  })
})
