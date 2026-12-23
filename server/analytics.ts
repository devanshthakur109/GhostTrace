import { gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import type { PGlite } from '@electric-sql/pglite'
import { calendar, indexBatch, summarize, type IndexedRecording } from '../shared/analytics.ts'

const unpack = promisify(gunzip)

// Pre-0.8 batches have NULL indexes. Fill these once, one compressed batch
// at a time, preserving the original bytes and allowing an interrupted run to resume.
export async function backfillIssues(db:PGlite) {
  const pending = await db.query<{recording_id:string;seq:number}>(`
    SELECT b.recording_id,b.seq FROM recording_batches b JOIN recordings r ON r.id=b.recording_id
    WHERE r.issue_count>0 AND b.issue_index IS NULL`)
  for (const {recording_id,seq} of pending.rows) {
    const args = [recording_id,seq]
    const batch = await db.query<{payload:Uint8Array}>('SELECT payload FROM recording_batches WHERE recording_id=$1 AND seq=$2',args)
    const events = JSON.parse((await unpack(batch.rows[0].payload)).toString('utf8'))
    await db.query('UPDATE recording_batches SET issue_index=$3::jsonb WHERE recording_id=$1 AND seq=$2',
      [...args,JSON.stringify(indexBatch(events,seq))])
  }
}

export async function analytics(db:PGlite,owner:string,project:string,days:number) {
  const now = Date.now()
  const starts = calendar(days,now)
  return summarize(await readRecordings(db,owner,project,starts[0],now),starts,now)
}

export async function readRecordings(db:PGlite,owner:string,project:string,start:number,end:number,affectedOnly=false) {
  const {rows} = await db.query<IndexedRecording>(`
    SELECT r.id,r.project_id AS "projectId", r.started_ms::float8 AS "startedAt", b.issue_index AS hits
    FROM recordings r JOIN projects p ON p.id=r.project_id
    LEFT JOIN recording_batches b ON b.recording_id=r.id AND r.issue_count>0 AND b.issue_index <> '[]'::jsonb
    WHERE p.owner_id=$1 AND r.saved_at IS NOT NULL AND ($2::uuid IS NULL OR r.project_id=$2)
      AND r.started_ms BETWEEN $3 AND $4 AND (NOT $5::boolean OR r.issue_count>0)
      ORDER BY r.started_ms DESC,r.id,b.seq`,
    [owner,project || null,start,end,affectedOnly])
  const records = new Map<string,IndexedRecording>()
  for (const row of rows) {
    const prior = records.get(row.id)
    if (!prior) records.set(row.id,{...row,hits:row.hits ?? []})
    else if (row.hits) prior.hits.push(...row.hits)
  }
  return [...records.values()]
}
