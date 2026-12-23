import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { createApi } from '../api.ts'
import { openDatabase } from '../db.ts'
import type { Health } from '../../shared/health.ts'

async function serve(probe: () => Promise<unknown>) {
  const server = createApi(probe).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  return {
    get: (path: string) => fetch(`http://127.0.0.1:${address.port}${path}`),
    close: () => { server.close(); server.closeAllConnections() },
  }
}

test('SQL health check succeeds and the installation survives reopening the database', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ghosttrace-test-'))
  try {
    const db = await openDatabase(dir)
    let previous: Date
    try {
      previous = await db.probe()
      assert.ok(previous instanceof Date)
      const api = await serve(db.probe)
      try {
        const response = await api.get('/api/health')
        assert.equal(response.status, 200)
        assert.equal(response.headers.get('cache-control'), 'no-store')
        const health = await response.json() as Health
        assert.equal(health.database, 'ok')
        assert.equal(health.api, 'ok')
        assert.equal(typeof health.databaseMs, 'number')
      } finally { api.close() }
    } finally { await db.close() }
    const reopened = await openDatabase(dir)
    try {
      assert.deepEqual(await reopened.probe(), previous)
    } finally { await reopened.close() }
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('a database failure returns 503 without exposing internal error details', async () => {
  const api = await serve(async () => { throw new Error('private detail') })
  try {
    const response = await api.get('/api/health')
    assert.equal(response.status, 503)
    const health = await response.json() as Health
    assert.equal(health.api, 'ok')
    assert.equal(health.database, 'unavailable')
    assert.equal(health.databaseMs, null)
    assert.ok(!JSON.stringify(health).includes('private detail'))
  } finally { api.close() }
})

test('unknown API routes and unsupported methods return JSON, never the frontend', async () => {
  const api = await serve(async () => 1)
  try {
    const response = await api.get('/api/unknown')
    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { error: 'Unknown API route' })
    assert.equal((await fetch(new URL('/api/health', response.url), { method: 'POST' })).status, 404)
  } finally { api.close() }
})
