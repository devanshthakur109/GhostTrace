import { Router, json } from 'express'
import type { PGlite, Transaction } from '@electric-sql/pglite'
import { validExclusions } from '../sdk/src/privacy.ts'
import { periods, type Privacy, type Changes, type SavedPolicy } from '../shared/privacy.ts'

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/
const expired = "r.saved_at <= now() - p.retention_days * interval '24 hours'"

// Use server save time, never the timestamp from an imported file. Both the
// preview and the delete see the same now() inside a policy update transaction.
export async function expireRecordings(db: PGlite | Transaction, projectId?: string) {
  const result = await db.query(`DELETE FROM recordings r USING projects p
    WHERE r.project_id=p.id AND p.retention_days>0 AND r.saved_at IS NOT NULL
      AND ${expired} AND ($1::uuid IS NULL OR p.id=$1)`, [projectId ?? null])
  return result.affectedRows ?? 0
}

async function readPolicy(tx: Transaction, id: string, owner: string) {
  const current = (await tx.query<Pick<Privacy,'projectId'|'revision'|'exclude'|'days'>>(
    `SELECT id AS "projectId",privacy_revision AS revision,privacy_exclusions AS "exclude",retention_days AS days
       FROM projects WHERE id=$1 AND owner_id=$2 FOR UPDATE`, [id,owner])).rows[0]
  if (!current) return
  const counts = (await tx.query<Pick<Privacy,'total'|'bytes'|'expired'>>(`
    SELECT count(*)::int AS total,coalesce(sum(stored_bytes),0)::float8 AS bytes,
      jsonb_build_object('0',0,
        '7',count(*) FILTER (WHERE saved_at <= now() - 7 * interval '24 hours'),
        '30',count(*) FILTER (WHERE saved_at <= now() - 30 * interval '24 hours'),
        '90',count(*) FILTER (WHERE saved_at <= now() - 90 * interval '24 hours')) AS expired
    FROM recordings WHERE project_id=$1 AND saved_at IS NOT NULL`, [id])).rows[0]
  return {...current, ...counts}
}

function valid(input: Changes) {
  return input && validExclusions(input.exclude) && periods.includes(input.days) &&
    Number.isSafeInteger(input.revision) && input.revision>=0 &&
    Object.keys(input).every(k => ['exclude','days','revision','confirmedCount'].includes(k))
}

export function privacyRoutes(db: PGlite) {
  const router = Router()
  const missing = { error: 'Project not found.' }
  router.get('/privacy/:id', async (req,res)=>{
    const id = req.params.id
    if (!uuid.test(id)) return res.status(404).json(missing)
    const policy = await db.transaction(tx=>readPolicy(tx,id,res.locals.user.id))
    if (!policy) return res.status(404).json(missing)
    res.json(policy)
  })
  router.patch('/privacy/:id', json({limit:'4kb'}), async (req,res)=>{
    const id = req.params.id
    const owner = res.locals.user.id
    const input: Changes = req.body
    if (!uuid.test(id)) return res.status(404).json(missing)
    if (!valid(input)) return res.status(400).json({error:'Invalid privacy settings.'})
    const result = await db.transaction(async tx=>{
      const current = await readPolicy(tx,id,owner)
      if (!current) return
      const apply = input.days !== 0 && current.days !== input.days
      if (input.revision !== current.revision || (apply && input.confirmedCount !== current.expired[input.days])) {
        return 'conflict'
      }
      await tx.query(`UPDATE projects SET retention_days=$2,privacy_exclusions=$3::jsonb,
        privacy_revision=privacy_revision+1 WHERE id=$1 AND owner_id=$4`,
        [id,input.days,JSON.stringify(input.exclude),owner])
      const deleted = apply ? await expireRecordings(tx,id) : 0
      const policy = await readPolicy(tx,id,owner)
      return {policy:policy!,deleted} satisfies SavedPolicy
    })
    if (!result) return res.status(404).json(missing)
    if (result==='conflict') return res.status(409).json({error:'Settings or the number of expired sessions changed. Reload and review before saving.'})
    res.json(result)
  })
  return router
}
