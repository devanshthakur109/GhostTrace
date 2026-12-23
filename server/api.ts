import express from 'express'
import type { Health } from '../shared/health.ts'
import type { PGlite } from '@electric-sql/pglite'
import { workspaceRouter } from './workspace.ts'

export function createApi(probe: () => Promise<unknown>, db?: PGlite) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.get('host') ?? '')) return res.sendStatus(403)
    res.set('X-Frame-Options', req.path === '/demo.html' ? 'SAMEORIGIN' : 'DENY')
    res.set('X-Content-Type-Options', 'nosniff')
    next()
  })
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/health', async (_req, res) => {
    const start = performance.now()
    const result: Health = {
      api: 'ok',
      database: 'unavailable',
      databaseMs: null,
      uptimeSeconds: Math.floor(process.uptime()),
      checkedAt: new Date().toISOString(),
    }
    try {
      await probe()
      result.databaseMs = Math.round((performance.now() - start) * 10) / 10
      result.database = 'ok'
    } catch {
      // Keep the API reachable during a database failure, without exposing SQL details.
      res.status(503)
    }
    res.json(result)
  })
  // Two fixed local response times make performance recordings repeatable.
  app.get('/api/demo/shipping', (req,res) => {
    res.set('Cache-Control','no-store')
    const timer=setTimeout(()=>res.json({delivery:'3 to 5 business days'}),req.query.slow==='1' ? 1350 : 80)
    res.on('close',()=>clearTimeout(timer))
  })
  // Deliberate local failure for the Keyform demo. No order or payment data.
  app.post('/api/demo/checkout', (_req,res) => {
    res.status(503).json({error:'Checkout service unavailable'})
  })
  if (db) app.use('/api', workspaceRouter(db))
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown API route' })
  })
  return app
}
