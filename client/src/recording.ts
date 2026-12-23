import { EventType, IncrementalSource, MouseInteractions, type eventWithTime } from '@rrweb/types'
import type { Recorder } from './demo/capture.ts'
import type { Exclusion } from '../../sdk/src/privacy.ts'
import type { SessionFile } from '../../shared/sessions.ts'
import { issueFrom, issueLabel } from '../../sdk/src/issues.ts'
import { timingFrom, timingLabel } from '../../sdk/src/performance.ts'

export const categories = ['Snapshot', 'Navigation', 'Click', 'Pointer', 'Scroll', 'DOM change', 'Input', 'JavaScript', 'Promise', 'Console', 'Network', 'Performance', 'Other'] as const
export type Category = typeof categories[number]
export type Row = { kind: Category; detail: string; elapsed: number; index: number }
export type Summary = {
  elapsed: number
  size: number
  count: number
  rows: Row[]
}

function describe(event: eventWithTime, label?: string): [Category, string] {
  const issue = issueFrom(event)
  const timing=timingFrom(event)
  if (timing) return ['Performance',timingLabel(timing)]
  if (issue) return [issue.kind,issueLabel(issue)]
  if (event.type === EventType.FullSnapshot) return ['Snapshot', 'Full page captured']
  if (event.type === EventType.Meta) return ['Snapshot', `Viewport ${event.data.width} × ${event.data.height}`]
  if (event.type === EventType.Custom && event.data.tag === 'navigation') {
    return ['Navigation', (event.data.payload as { page: string }).page]
  }
  if (event.type !== EventType.IncrementalSnapshot) return ['Other', 'Page event']
  const data = event.data
  switch (data.source) {
    case IncrementalSource.MouseInteraction:
      if (data.type === MouseInteractions.Click) return ['Click', label || `At ${data.x}, ${data.y}`]
      return ['Other', MouseInteractions[data.type] || 'Interaction']
    case IncrementalSource.MouseMove:
    case IncrementalSource.TouchMove:
    case IncrementalSource.Drag:
      return ['Pointer', `${data.positions.length} sampled point${data.positions.length === 1 ? '' : 's'}`]
    case IncrementalSource.Scroll: return ['Scroll', `Offset ${Math.round(data.y)} px`]
    case IncrementalSource.Mutation: {
      const total = data.adds.length + data.removes.length + data.attributes.length + data.texts.length
      return ['DOM change', `${total} page update${total === 1 ? '' : 's'}`]
    }
    case IncrementalSource.Input: return ['Input', 'Value masked']
    case IncrementalSource.ViewportResize: return ['Other', `Resized to ${data.width} × ${data.height}`]
    default: return ['Other', 'Browser event']
  }
}

export function clock(ms: number) {
  const value = Math.floor(ms / 1000)
  return [Math.floor(value / 60), value % 60].map(n => String(n).padStart(2, '0')).join(':')
}

const limits = { ms: 180000, bytes: 5 * 1024 * 1024, events: 5000 }
const encoder = new TextEncoder()

export class Recording {
  readonly projectId: string
  readonly id = crypto.randomUUID()
  readonly started = Date.now()
  private readonly baseline = performance.now()
  private readonly events: string[] = []
  private readonly timeline: Row[] = []
  private size = 0
  private ended?: number
  private release?: () => void
  private hasSnapshot = false

  constructor(projectId: string) { this.projectId = projectId }

  start(recorder: Recorder, exclude: Exclusion[], onLimit: () => void) {
    if (this.release || this.ended !== undefined) throw new Error('Already started')
    this.release = recorder.start((event, label) => {
      if (this.ended !== undefined) return
      const raw = JSON.stringify(event)
      const length = encoder.encode(raw).length
      const elapsed = Math.max(0, event.timestamp - this.started)
      if (this.size + length > limits.bytes || this.events.length >= limits.events || elapsed >= limits.ms) {
        this.stop()
        queueMicrotask(onLimit)
        return
      }
      const [kind, detail] = describe(event, label)
      if (event.type === EventType.FullSnapshot) this.hasSnapshot = true
      this.size += length
      this.timeline.push({ kind, detail, elapsed, index: this.events.length })
      this.events.push(raw)
    }, exclude)
    if (!this.hasSnapshot) {
      this.stop()
      throw new Error('Missing snapshot')
    }
    const timer = window.setTimeout(onLimit, limits.ms)
    const release = this.release
    this.release = () => { clearTimeout(timer); release() }
  }

  stop() {
    this.ended ??= performance.now()
    this.release?.()
    this.release = undefined
  }

  summary(kind?: Category): Summary {
    const filtered = kind ? this.timeline.filter(row => row.kind === kind) : this.timeline
    return {
      count: this.events.length, size: this.size, elapsed: (this.ended ?? performance.now()) - this.baseline,
      rows: filtered.slice(-100).reverse(),
    }
  }

  file(): SessionFile {
    if (this.ended === undefined) throw new Error('Stop recording before saving.')
    return {
      format: 'ghosttrace-demo-v1', sessionId: this.id, projectId: this.projectId,
      startedAt: this.started, durationMs: Math.round(this.ended - this.baseline),
      events: this.events.map(raw => JSON.parse(raw)),
    }
  }

  download() {
    const blob = new Blob([JSON.stringify(this.file())], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'ghosttrace-' + this.id + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
