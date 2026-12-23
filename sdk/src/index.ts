import { captureDOM } from './capture.ts'
import { validExclusions, type Exclusion } from './privacy.ts'
export type { Exclusion } from './privacy.ts'

export type TraceEvent = { type: number; timestamp: number; data: unknown }
export type Batch = {
  projectId: string
  sessionId: string
  sequence: number
  batchId: string
  events: TraceEvent[]
}
export type Options = {
  projectId: string
  exclude?: readonly Exclusion[]
  batchSize?: number
  batchInterval?: number
  maxRetries?: number
  onBatch?: (batch: Batch, signal: AbortSignal) => void | Promise<void>
  onStop?: (result: Status) => void
}
export type Status = {
  state: 'ready' | 'recording' | 'stopped'
  sessionId: string
  eventCount: number
  batches: number
  delivered: number
  retries: number
  failed: number
  reason?: 'manual' | 'pagehide' | 'limit'
}
export type Recording = {
  format: 'ghosttrace-sdk-v1'
  projectId: string
  sessionId: string
  startedAt: number
  durationMs: number
  events: TraceEvent[]
}
export interface Client {
  start(permission: { consent: true }): string
  status(): Status
  flush(): Promise<void>
  stop(): Promise<Status>
  exportRecording(): Recording
  download(): void
}

function option(n: number, min: number, max: number, name: string) {
  if (!Number.isInteger(n) || n < min || n > max) throw new RangeError(name + ' must be between ' + min + ' and ' + max)
  return n
}

const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))

async function deliver(callback: NonNullable<Options['onBatch']>, batch: Batch) {
  const controller = new AbortController()
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort()
          reject(new Error('Delivery timeout'))
        }, 5000)
      }),
      Promise.resolve().then(() => callback(structuredClone(batch), controller.signal)),
    ])
  } finally { clearTimeout(timeout) }
}

/** Create one opt-in session. No capture, requests or storage during init. */
export function init(options: Options): Client {
  const { projectId, onBatch, onStop } = options
  const requested = options.exclude === undefined ? [] : options.exclude
  if (!validExclusions(requested)) throw new TypeError('Invalid recording exclusions')
  const exclude = [...requested]
  if (typeof projectId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(projectId)) throw new TypeError('Invalid project ID')
  const batchSize = option(options.batchSize ?? 50, 1, 500, 'batchSize')
  const interval = option(options.batchInterval ?? 5000, 100, 60000, 'batchInterval')
  const maxRetries = option(options.maxRetries ?? 2, 0, 4, 'maxRetries')
  if (onBatch !== undefined && typeof onBatch !== 'function') throw new TypeError('Invalid onBatch')
  const info: Status = { state: 'ready', sessionId: '', eventCount: 0, batches: 0, delivered: 0, retries: 0, failed: 0 }
  const events: TraceEvent[] = []
  const status = () => ({ ...info })
  const encoder = new TextEncoder()
  let began = 0, elapsed = 0, bytes = 0, cursor = 0
  let release: (() => void) | undefined
  let tick: number | undefined, limit: number | undefined
  let delivery = Promise.resolve()
  let finished: Promise<Status> | undefined
  let halted = false
  let inCallback = false

  function enqueue() {
    const sequence = info.batches++
    const batch: Batch = {
      projectId, sessionId: info.sessionId, sequence, batchId: info.sessionId + ':' + sequence,
      events: events.slice(cursor, cursor + batchSize),
    }
    cursor += batch.events.length
    if (!onBatch) return
    // Serialize deliveries. Once retries are exhausted, preserve the remaining
    // sequence in the local export instead of sending a stream with holes.
    delivery = delivery.then(async () => {
      if (halted) { info.failed++; return }
      for (let i = 0; i <= maxRetries; i++) {
        if (i) { info.retries++; await wait(200 * 2 ** (i - 1)) }
        try {
          await deliver((data, signal) => {
            // Do not generate more diagnostic batches from the upload itself.
            inCallback = true
            try { return onBatch(data,signal) }
            finally { inCallback = false }
          }, batch)
          info.delivered++
          return
        } catch { /* A rejected or timed out callback is eligible for retry. */ }
      }
      halted = true
      info.failed++
    })
  }

  function flush() {
    while (cursor < events.length) enqueue()
    return delivery
  }

  const leaving = () => { void finish('pagehide') }
  function finish(reason: Status['reason']): Promise<Status> {
    if (finished) return finished
    if (info.state === 'ready') return Promise.resolve(status())
    info.state = 'stopped'
    info.reason = reason
    elapsed = Math.max(0, Date.now() - began)
    clearInterval(tick)
    clearTimeout(limit)
    window.removeEventListener('pagehide', leaving)
    release?.()
    release = undefined
    finished = flush().then(() => {
      try { onStop?.(status()) } catch { /* Consumer errors do not destroy the export. */ }
      return status()
    })
    return finished
  }

  function start(permission: { consent: true }) {
    if (permission?.consent !== true) throw new Error('Recording requires explicit consent')
    if (info.state !== 'ready') throw new Error('Create a new client for a new session.')
    if (!globalThis.crypto?.randomUUID) throw new Error('Use localhost or HTTPS.')
    info.sessionId = crypto.randomUUID()
    info.state = 'recording'
    began = Date.now()
    let initializing = true
    let limited = false
    try {
      release = captureDOM(event => {
        if (limited || info.state !== 'recording') return
        const length = encoder.encode(JSON.stringify(event)).length
        if (bytes + length > 5 * 1024 * 1024 || events.length >= 5000 || Date.now() - began >= 180000) {
          limited = true
          queueMicrotask(() => { void finish('limit') })
          return
        }
        bytes += length
        events.push(event)
        info.eventCount++
        if (!initializing && events.length - cursor >= batchSize) void flush()
      },false,() => inCallback,exclude)
      initializing = false
      if (!events.some(event => event.type === 2)) throw new Error('No initial snapshot. Check page size and readiness.')
    } catch (err) {
      release?.()
      info.state = 'ready'
      info.sessionId = ''
      info.eventCount = bytes = events.length = 0
      throw err
    }
    if (events.length >= batchSize) void flush()
    tick = window.setInterval(flush, interval)
    limit = window.setTimeout(() => { void finish('limit') }, 180000)
    window.addEventListener('pagehide', leaving)
    return info.sessionId
  }

  function exportRecording(): Recording {
    if (info.state !== 'stopped') throw new Error('Stop recording before exporting.')
    return {
      format: 'ghosttrace-sdk-v1', projectId, sessionId: info.sessionId, startedAt: began,
      durationMs: elapsed, events: structuredClone(events),
    }
  }

  function download() {
    const blob = new Blob([JSON.stringify(exportRecording())], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'ghosttrace-' + info.sessionId + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return { start, status, flush, stop: () => finish('manual'), exportRecording, download }
}

/** Add visible start/stop controls. Returns a cleanup function for SPA unmounts. */
export function mount(options: Options): () => void {
  if (!document.body) throw new Error('Mount after the page is ready.')
  const panel = document.createElement('div')
  panel.setAttribute('data-gt-private', '')
  panel.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483647;max-width:calc(100vw - 28px)'
  const root = panel.attachShadow({ mode: 'open' })
  const bar = document.createElement('div')
  bar.style.cssText = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#15191b;color:#fff;padding:12px 15px;font:13px system-ui;border-radius:12px;box-shadow:0 4px 20px #0003'
  const label = document.createElement('span')
  const action = document.createElement('button')
  action.type = 'button'
  action.style.cssText = 'background:#bcfa7b;border:0;color:#142509;padding:9px 12px;border-radius:7px;cursor:pointer;font:600 13px system-ui'
  const session = init({ ...options, onStop(result) {
    label.textContent = 'GhostTrace · ' + result.eventCount + ' events'
    action.disabled = false
    action.textContent = 'Export JSON'
    options.onStop?.(result)
  } })
  label.textContent = 'GhostTrace · Record interactions on this page?'
  action.textContent = 'Start recording'
  action.onclick = () => {
    if (session.status().state === 'ready') {
      try {
        session.start({ consent: true })
        label.textContent = '● GhostTrace recording'
        action.textContent = 'Stop recording'
      } catch { label.textContent = 'Could not start. Check localhost or HTTPS.' }
    } else if (session.status().state === 'recording') {
      action.disabled = true
      label.textContent = 'Finishing…'
      void session.stop()
    } else session.download()
  }
  bar.append(label, action)
  root.append(bar)
  document.body.append(panel)
  return () => { void session.stop(); panel.remove() }
}

const project = typeof document !== 'undefined' && document.currentScript?.getAttribute('data-ghosttrace-project')
if (project) {
  const exclude = document.currentScript?.getAttribute('data-ghosttrace-exclude')?.trim().split(/\s+/)
  if (exclude && !validExclusions(exclude)) throw new TypeError('Invalid recording exclusions')
  const install = () => mount({ projectId: project, exclude })
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true })
  else install()
}

export default { init, mount }
