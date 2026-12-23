import { randomUUID } from 'node:crypto'
import type { PGlite } from '@electric-sql/pglite'
import express, { type ErrorRequestHandler } from 'express'
import { colors, type Draft, type Event, type Project } from '../shared/workspace.ts'
import { addAuthentication } from './auth.ts'
import { sessionRoutes } from './sessions.ts'
import { managementRoutes } from './management.ts'
import { privacyRoutes } from './privacy.ts'

const columns = 'id,name,origin,color,archived,created_at AS "createdAt",updated_at AS "updatedAt"'
const validId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
class Invalid extends Error {}

function projectFields(body: Partial<Draft>): Draft {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const color = body.color
  if (!name || name.length > 60) throw new Invalid('Enter a project name of up to 60 characters.')
  if (!color || !colors.includes(color)) throw new Invalid('Choose a project color.')
  if (typeof body.origin !== 'string') throw new Invalid('Check the site URL.')
  let origin = ''
  if (body.origin.trim()) {
    const url = URL.parse(body.origin.trim())
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash || url.origin.length > 300) {
      throw new Invalid('Use a site address like http://localhost:3000 without a path, login or query.')
    }
    origin = url.origin
  }
  return { name, color, origin }
}

export function workspaceRouter(db: PGlite) {
  const router = express.Router()
  router.use((req, res, next) => {
    const known = (req.method === 'GET' && ['/workspace','/sessions','/analytics','/performance'].includes(req.path)) ||
      (req.path === '/issues' && ['GET','PATCH'].includes(req.method)) ||
      (['GET','PATCH'].includes(req.method) && /^\/privacy\/[^/]+$/.test(req.path)) ||
      (['GET','DELETE'].includes(req.method) && /^\/sessions\/[^/]+$/.test(req.path)) ||
      (req.method === 'POST' && req.path === '/events/batch') ||
      (req.method === 'POST' && ['/signup', '/login', '/logout', '/projects'].includes(req.path)) ||
      (req.method === 'PATCH' && /^\/projects\/[^/]+$/.test(req.path))
    if (!known) return next('router')
    if (req.method !== 'GET' && (!req.is('application/json') ||
        req.get('origin') !== 'http://' + req.get('host') || req.get('sec-fetch-site') === 'cross-site')) {
      return res.status(403).json({ error: 'Use the local GhostTrace page to make changes.' })
    }
    next()
  })
  router.use(['/login','/logout','/signup','/projects'], express.json({ limit: '8kb' }))
  addAuthentication(router, db)
  router.use(sessionRoutes(db))
  router.use(managementRoutes(db))
  router.use(privacyRoutes(db))
  router.get('/workspace', async (_req, res) => {
    const user = res.locals.user
    const projects = await db.query<Project>(
      `SELECT ${columns} FROM projects WHERE owner_id=$1 ORDER BY updated_at DESC`, [user.id])
    const events = await db.query<Event>(
      `SELECT e.id,e.project_id AS "projectId",e.project_name AS "projectName",
              e.action,e.occurred_at AS "occurredAt"
       FROM project_events e JOIN projects p ON e.project_id=p.id
       WHERE p.owner_id=$1 ORDER BY e.occurred_at DESC LIMIT 6`, [user.id])
    res.json({ user, projects: projects.rows, events: events.rows })
  })

  router.post('/projects', async (req, res) => {
    const { name, color, origin } = projectFields(req.body ?? {})
    const id = randomUUID()
    await db.transaction(async tx => {
      await tx.query('INSERT INTO projects (id,owner_id,name,origin,color) VALUES ($1,$2,$3,$4,$5)',
        [id, res.locals.user.id, name, origin, color])
      await tx.query("INSERT INTO project_events (id,project_id,project_name,action) VALUES ($1,$2,$3,'created')",
        [randomUUID(), id, name])
    })
    res.status(201).json({ id })
  })

  router.patch('/projects/:id', async (req, res) => {
    const id = req.params.id
    const owner = res.locals.user.id
    const missing = { error: 'Project not found.' }
    if (!validId.test(id)) return res.status(404).json(missing)
    const changed = await db.transaction(async tx => {
      const current = (await tx.query<Project>(
        `SELECT ${columns} FROM projects WHERE id=$1 AND owner_id=$2 FOR UPDATE`, [id, owner])).rows[0]
      if (!current) return false
      let action: Event['action']
      let next: Draft = current
      let archived = current.archived
      if (typeof req.body?.archived === 'boolean') {
        archived = req.body.archived
        if (archived === current.archived) return true
        action = archived ? 'archived' : 'restored'
      } else {
        if (archived) throw new Invalid('Restore this project before editing it.')
        next = projectFields(req.body ?? {})
        if (next.name === current.name && next.color === current.color && next.origin === current.origin) return true
        action = 'updated'
      }
      await tx.query(
        'UPDATE projects SET name=$1,origin=$2,color=$3,archived=$4,updated_at=now() WHERE id=$5 AND owner_id=$6',
        [next.name, next.origin, next.color, archived, id, owner])
      await tx.query('INSERT INTO project_events (id,project_id,project_name,action) VALUES ($1,$2,$3,$4)',
        [randomUUID(), id, next.name, action])
      return true
    })
    if (!changed) return res.status(404).json(missing)
    res.json({ id })
  })

  const report: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof Invalid) return res.status(400).json({ error: error.message })
    if (error?.code === '23505') return res.status(409).json({ error: 'You already have a project with this name. Check archived projects too.' })
    if (error?.status === 413 || error?.status === 400) return res.status(error.status).json({ error: 'Invalid request body.' })
    res.status(500).json({ error: 'Could not complete the request. Check system health and try again.' })
  }
  router.use(report)
  return router
}
