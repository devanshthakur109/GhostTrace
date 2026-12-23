import type { PGlite } from '@electric-sql/pglite'
import { Router, json } from 'express'
import { groupIdentity, summarize, type Hit } from '../shared/analytics.ts'
import { initialState, noteLimit, priorities, statuses, type IssueState } from '../shared/management.ts'
import { readRecordings } from './analytics.ts'

const columns = 'status,priority,notes,revision, (extract(epoch from updated_at)*1000)::float8 AS "updatedAt"'
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/

export function managementRoutes(db:PGlite) {
  const router = Router()
  router.get('/issues', async (_req,res) => {
    const owner = res.locals.user.id
    const records = await readRecordings(db,owner,'',0,Date.now(),true)
    const {groups} = summarize(records,[0],Date.now())
    const {rows} = await db.query<IssueState & {key:string}>(`
      SELECT m.group_key AS key, ${columns}
      FROM issue_management m WHERE m.project_id IN (SELECT id FROM projects WHERE owner_id=$1)`,[owner])
    const states = new Map(rows.map(({key,...state})=>[key,state]))
    res.json(groups.map(group=>({...group,state:states.get(group.key) ?? initialState()})))
  })

  router.patch('/issues',json({limit:'20kb'}),async (req,res) => {
    const {sessionId,event,status,priority,notes,revision} = req.body ?? {}
    if (typeof sessionId !== 'string' || !uuid.test(sessionId) ||
        !Number.isSafeInteger(event) || event<0 || event>=5000 ||
        !Number.isSafeInteger(revision) || revision<0 || revision>2147483646 ||
        !statuses.includes(status) || !priorities.includes(priority) ||
        typeof notes !== 'string' || notes.length>noteLimit || notes.includes('\0')) {
      return res.status(400).json({error:'Invalid issue update. Check status, priority and notes.'})
    }

    const result = await db.transaction(async tx => {
      // Resolve the group on the server using an actual event owned by this account.
      const record = (await tx.query<{project:string;hits:Hit[]}>(`
        SELECT r.project_id AS project,b.issue_index AS hits FROM recordings r
        JOIN projects p ON p.id=r.project_id JOIN recording_batches b ON b.recording_id=r.id
        WHERE p.owner_id=$1 AND r.id=$2 AND r.saved_at IS NOT NULL AND b.seq=$3 FOR UPDATE OF r`,
        [res.locals.user.id,sessionId,Math.floor(event/200)])).rows[0]
      const hit = record?.hits?.find(h=>h.event===event)
      if (!hit) return null
      const {key} = groupIdentity(record.project,hit.issue)
      const params = [record.project,key,status,priority,notes]
      // A stale tab must never silently replace a more recent note.
      const update = revision === 0
        ? await tx.query<IssueState>(`INSERT INTO issue_management(project_id,group_key,status,priority,notes)
            VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING ${columns}`,params)
        : await tx.query<IssueState>(`UPDATE issue_management SET status=$3,priority=$4,notes=$5,
            revision=revision+1,updated_at=now()
            WHERE project_id=$1 AND group_key=$2 AND revision=$6 RETURNING ${columns}`,[...params,revision])
      return update.rows.length ? update.rows[0] : false
    })
    if (result === null) return res.status(404).json({error:'Issue not found. Refresh the issue list.'})
    if (result === false) return res.status(409).json({error:'This issue changed in another tab. Review the latest version before saving.'})
    res.json(result)
  })
  return router
}
