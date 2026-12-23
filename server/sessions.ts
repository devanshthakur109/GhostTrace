import { gzip, gunzip } from 'node:zlib'
import { issueFrom, issueTag } from '../sdk/src/issues.ts'
import { indexBatch } from '../shared/analytics.ts'
import { analytics } from './analytics.ts'
import { performanceReport } from './performance.ts'
import { timingFrom, timingTag } from '../sdk/src/performance.ts'
import { samples } from '../shared/performance.ts'
import { promisify } from 'node:util'
import { Router, json, type ErrorRequestHandler } from 'express'
import type { PGlite } from '@electric-sql/pglite'
import type { EventRecord, SessionFile, SessionInfo, SessionPage } from '../shared/sessions.ts'

const compress = promisify(gzip)
const decompress = promisify(gunzip)
const maxBytes = 5 * 1024 * 1024
const pageSize = 10
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/
const formats = ['ghosttrace-demo-v1', 'ghosttrace-sdk-v1']
type Upload = SessionFile & { sequence: number; batchId: string; eventCount: number }
type Progress = { format: string; started: number; duration: number; expected: number; received: number; batches: number; bytes: number; complete: boolean }
class Problem extends Error {
  status: number
  constructor(status: number, text: string) {
    super(text)
    this.status = status
  }
}
const validNumber = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max
const missing = () => new Problem(404, 'Session not found.')
const conflict = () => new Problem(409, 'This session ID already has different recording data.')

function validate(body: Upload) {
  if (!body || typeof body.projectId !== 'string' || !uuid.test(body.projectId) ||
      typeof body.sessionId !== 'string' || !uuid.test(body.sessionId) || !formats.includes(body.format) ||
      !validNumber(body.startedAt, 1, 8640000000000000) || !validNumber(body.durationMs, 0, 86400000) ||
      !validNumber(body.eventCount, 1, 5000) || !validNumber(body.sequence, 0, 24) ||
      body.batchId !== body.sessionId + ':' + body.sequence ||
      !Array.isArray(body.events) || !body.events.length ||
      body.events.length !== Math.min(200, body.eventCount - body.sequence * 200)) {
    throw new Problem(400, 'Invalid session or batch. Choose an original GhostTrace export.')
  }
  let issues = 0
  for (const event of body.events) {
    if (!event || !validNumber(event.timestamp, 1, 8640000000000000) || !validNumber(event.type, 0, 8) ||
        !event.data || typeof event.data !== 'object' || Array.isArray(event.data)) {
      throw new Problem(400, 'Invalid event in recording.')
    }
    if (event.type === 5 && event.data.tag === timingTag &&
        (!timingFrom(event) || Object.keys(event.data).length!==2 || Object.keys(event).some(k=>!['timestamp','type','data'].includes(k)))) {
      throw new Problem(400,'Invalid performance event.')
    }
    if (event.type === 5 && event.data.tag === issueTag) {
      if (!issueFrom(event) || Object.keys(event.data).length !== 2) throw new Problem(400, 'Invalid diagnostic event.')
      issues++
    }
    if (event.type === 3 && event.data.source === 5 &&
        (typeof event.data.text !== 'string' || !/^\**$/.test(event.data.text))) {
      throw new Problem(400, 'This file contains unmasked input. Use an original masked recording.')
    }
  }
  if (!body.sequence && !body.events.some(event => event.type === 2 && event.data.node && typeof event.data.node === 'object')) {
    throw new Problem(400, 'Recording is missing its initial DOM snapshot.')
  }
  return issues
}

async function save(db: PGlite, owner: string, body: Upload) {
  const issues = validate(body)
  const { projectId, sessionId, startedAt, durationMs, format, events, sequence, eventCount } = body
  const plain = Buffer.from(JSON.stringify(events))
  // Match the SDK budget, excluding JSON array delimiters and separator commas.
  const bytes = plain.length - events.length - 1
  if (bytes > maxBytes) throw new Problem(413, 'Recording exceeds 5 MiB.')
  const payload = await compress(plain)
  return db.transaction(async tx => {
    const project = (await tx.query<{archived: boolean}>(
      'SELECT archived FROM projects WHERE id=$1 AND owner_id=$2 FOR UPDATE', [projectId, owner])).rows[0]
    if (!project) throw new Problem(404, 'Choose a recording from one of your projects.')
    if (project.archived) throw new Problem(409, 'Restore this project before saving a session.')
    if (sequence === 0) {
      await tx.query(`INSERT INTO recordings (id, project_id, format, started_ms, duration_ms, expected_events)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [sessionId, projectId, format, startedAt, durationMs, eventCount])
    }
    const state = (await tx.query<Progress>(
      `SELECT format,started_ms::float8 AS started,duration_ms AS duration,expected_events AS expected,
              event_count AS received,batch_count AS batches,event_bytes AS bytes,saved_at IS NOT NULL AS complete
       FROM recordings WHERE id=$1 AND project_id=$2 FOR UPDATE`, [sessionId, projectId])).rows[0]
    if (!state || state.batches < sequence) throw new Problem(409, 'Missing earlier batch or incorrect project. Retry the full save.')
    if (state.expected !== eventCount || state.started !== startedAt || state.duration !== durationMs || state.format !== format) throw conflict()
    if (sequence < state.batches) {
      const prior = await tx.query<{payload: Uint8Array}>(
        'SELECT payload FROM recording_batches WHERE recording_id=$1 AND seq=$2', [sessionId, sequence])
      if (!(await decompress(prior.rows[0].payload)).equals(plain)) throw conflict()
      return { sessionId, complete: state.complete, duplicate: true }
    }
    if (state.complete) throw conflict()
    if (state.bytes + bytes > maxBytes) throw new Problem(413, 'Recording exceeds 5 MiB.')
    const complete = state.received + events.length === eventCount
    await tx.query('INSERT INTO recording_batches (recording_id, seq, payload, issue_index, timing_index) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb)',
      [sessionId, sequence, new Uint8Array(payload), JSON.stringify(indexBatch(events,sequence)), JSON.stringify(samples(events,sequence))])
    await tx.query(`UPDATE recordings SET event_count=event_count+$2, batch_count=batch_count+1,
        event_bytes=event_bytes+$3, original_bytes=original_bytes+$4, stored_bytes=stored_bytes+$5,
        issue_count=issue_count+$7, saved_at=CASE WHEN $6 THEN now() ELSE NULL END, touched_at=now() WHERE id=$1`,
      [sessionId, events.length, bytes, plain.length, payload.length, complete, issues])
    return { sessionId, complete, duplicate: false }
  })
}

const fields = `r.id AS "sessionId", r.project_id AS "projectId",r.format, r.started_ms::float8 AS "startedAt",
 r.duration_ms AS "durationMs",r.event_count AS "eventCount",r.issue_count AS "issueCount", r.batch_count AS "batchCount",
 r.original_bytes AS "originalBytes", r.stored_bytes AS "storedBytes", r.saved_at AS "savedAt"`
const owned = 'FROM recordings r JOIN projects p ON p.id=r.project_id WHERE p.owner_id=$1 AND r.saved_at IS NOT NULL'

export function sessionRoutes(db: PGlite) {
  const router = Router()
  router.post('/events/batch', json({ limit: '6mb', inflate: false }), async (req, res) => {
    const receipt = await save(db, res.locals.user.id, req.body)
    res.status(receipt.duplicate ? 200 : 201).json(receipt)
  })

  router.get(['/analytics','/performance'], async (req,res) => {
    const project = req.query.project ?? ''
    const days = req.query.days ?? '7'
    if (typeof project !== 'string' || (project && !uuid.test(project)) ||
        typeof days !== 'string' || !['7','30','90'].includes(days)) throw new Problem(400,'Invalid analytics filter.')
    const report=req.path==='/performance'?performanceReport:analytics
    res.json(await report(db,res.locals.user.id,project,Number(days)))
  })

  router.get('/sessions', async (req, res) => {
    const page = Number(req.query.page ?? 1)
    const project = req.query.project ?? ''
    const format = req.query.format ?? ''
    if (!validNumber(page, 1, 1000000) || typeof project !== 'string' || (project && !uuid.test(project)) ||
        typeof format !== 'string' || (format && !formats.includes(format))) throw new Problem(400, 'Invalid session filter.')
    const args = [res.locals.user.id, project || null, format || null]
    const where = owned + ' AND ($2::uuid IS NULL OR r.project_id=$2) AND ($3::text IS NULL OR r.format=$3)'
      + (req.query.issues === '1' ? ' AND r.issue_count > 0' : '')
    const result = await db.transaction(async tx => {
      const totals = (await tx.query<Omit<SessionPage, 'rows' | 'pageSize'>>(
        `SELECT count(*)::int AS total, coalesce(sum(original_bytes),0)::float8 AS original,
          coalesce(sum(stored_bytes),0)::float8 AS stored, coalesce(sum(event_count),0)::float8 AS events ${where}`, args)).rows[0]
      const { rows } = await tx.query<SessionInfo>(
        `SELECT ${fields} ${where} ORDER BY r.saved_at DESC, r.id DESC LIMIT $4 OFFSET $5`,
        [...args, pageSize, (page - 1) * pageSize])
      return { ...totals, rows, pageSize }
    })
    res.json(result)
  })

  router.get('/sessions/:id', async (req, res) => {
    const id = req.params.id
    if (!uuid.test(id)) throw missing()
    const { meta, parts } = await db.transaction(async tx => {
      const meta = (await tx.query<SessionInfo>(`SELECT ${fields} ${owned} AND r.id=$2`, [res.locals.user.id, id])).rows[0]
      if (!meta) throw missing()
      const parts = (await tx.query<{payload: Uint8Array}>(
        'SELECT payload FROM recording_batches WHERE recording_id=$1 ORDER BY seq', [id])).rows
      return { meta, parts }
    })
    const events: EventRecord[] = []
    for (const part of parts) events.push(...JSON.parse((await decompress(part.payload)).toString('utf8')))
    if (events.length !== meta.eventCount) throw new Problem(500, 'Saved recording is incomplete.')
    const { sessionId, projectId, format, durationMs, startedAt } = meta
    const file = { sessionId, projectId, format, startedAt, durationMs, events }
    res.json(req.query.details === '1' ? {meta,file} : file)
  })

  router.delete('/sessions/:id', async (req, res) => {
    if (!uuid.test(req.params.id)) throw missing()
    const { rows } = await db.query(
      `DELETE FROM recordings WHERE id=$1 AND project_id IN (SELECT id FROM projects WHERE owner_id=$2)
       AND saved_at IS NOT NULL RETURNING id`, [req.params.id, res.locals.user.id])
    if (!rows.length) throw missing()
    res.json({ ok: true })
  })
  const handle: ErrorRequestHandler = (err, _req, res, next) => {
    if (err instanceof Problem) return res.status(err.status).json({ error: err.message })
    if (err?.status === 415) return res.status(415).json({ error: 'Expected uncompressed JSON.' })
    next(err)
  }
  router.use(handle)
  return router
}
