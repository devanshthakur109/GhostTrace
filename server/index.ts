import { createServer, type RequestListener } from 'node:http'
import { once } from 'node:events'
import { access } from 'node:fs/promises'
import { resolve } from 'node:path'
import express from 'express'
import { createApi } from './api.ts'
import { openDatabase } from './db.ts'

const root = resolve(import.meta.dirname, '..')
const production = process.argv.includes('--production')
const host = '127.0.0.1'
const testing = process.argv.includes('--test-db')
const port = testing ? 4318 : 4317
const url = `http://${host}:${port}`
// The first launch can take a few seconds while PostgreSQL initializes its files.
const warmingUp: RequestListener = (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Retry-After', '2')
  if (req.url?.startsWith('/api/')) {
    res.writeHead(503, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Starting GhostTrace' }))
  } else {
    res.writeHead(503, { 'Content-Type': 'text/html' })
    res.end('<meta http-equiv="refresh" content="2"><title>GhostTrace</title>Starting GhostTrace...')
  }
}
const server = createServer(warmingUp)
let db: Awaited<ReturnType<typeof openDatabase>> | undefined
let vite: import('vite').ViteDevServer | undefined

async function shutdown() {
  if (server.listening) {
    server.close()
    server.closeAllConnections()
  }
  await vite?.close()
  await db?.close()
}

async function start() {
  // Reserve the one local port before opening the single-process data directory.
  server.listen(port, host)
  await once(server, 'listening')
  const database = await openDatabase(testing ? 'memory://' : resolve(root, '.data', 'postgres'))
  db = database
  const app = createApi(database.probe, database.db)
  if (production) {
    const dist = resolve(root, 'dist')
    await access(resolve(dist, 'index.html'))
    app.use(express.static(dist))
  } else {
    const { createServer: createViteServer } = await import('vite')
    vite = await createViteServer({
      root: resolve(root, 'client'),
      configLoader: 'native',
      cacheDir: resolve(root, 'node_modules', testing ? '.vite-test' : '.vite'),
      server: { middlewareMode: true, hmr: { server }, fs: { allow: [resolve(root, 'client'), resolve(root, 'sdk/src'), resolve(root, 'node_modules')] } },
    })
    app.use(vite.middlewares)
  }
  server.off('request', warmingUp)
  server.on('request', app)
  console.log(`\nGhostTrace ready at ${url}\nAPI health: ${url}/api/health\nPress Ctrl+C to stop.\n`)
}

try {
  await start()
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, async () => {
      await shutdown()
      process.exit(0)
    })
  }
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
    console.error(`Port ${port} is busy. Check whether GhostTrace is already running at ${url}.`)
  } else {
    console.error('Could not start GhostTrace.', error)
  }
  await shutdown()
  process.exitCode = 1
}
