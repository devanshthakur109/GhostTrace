import type { PGlite } from '@electric-sql/pglite'
import { calendar,type Hit } from '../shared/analytics.ts'
import { combine,type Sample,type Measurement } from '../shared/performance.ts'

type Batch = {id:string;projectId:string;startedAt:number;timings:Sample[]|null;issues:Hit[]|null}

export async function performanceReport(db:PGlite,owner:string,project:string,days:number) {
  const now=Date.now()
  const start=calendar(days,now)[0]
  const {rows}=await db.query<Batch>(`
    SELECT r.id,r.project_id AS "projectId",r.started_ms::float8 AS "startedAt",
           b.timing_index AS timings,b.issue_index AS issues
    FROM recordings r JOIN projects p ON p.id=r.project_id
      JOIN recording_batches b ON b.recording_id=r.id
    WHERE p.owner_id=$1 AND r.saved_at IS NOT NULL AND ($2::uuid IS NULL OR r.project_id=$2)
      AND r.started_ms BETWEEN $3 AND $4
      AND (b.timing_index <> '[]'::jsonb OR b.issue_index <> '[]'::jsonb)
    ORDER BY r.started_ms DESC,r.id,b.seq`,[owner,project || null,start,now])
  const records:Measurement[]=[]
  for (const {id,projectId,startedAt,timings,issues} of rows) {
    for (const sample of combine(timings??[],issues??[])) records.push({id,projectId,startedAt,...sample})
  }
  return records
}
