import { EventType, IncrementalSource as Source, MouseInteractions, NodeType, type serializedNodeWithId } from '@rrweb/types'
import type { EventRecord, SessionFile } from '../../shared/sessions.ts'
import { issueFrom, issueLabel, type Issue } from '../../sdk/src/issues.ts'
import { timingFrom, timingLabel, type Timing } from '../../sdk/src/performance.ts'

export type Cue = { at: number; kind: 'Page' | 'Click' | 'Input' | 'Scroll' | 'Snapshot' | 'Issue' | 'Timing'; label: string; issue?:Issue; timing?:Timing; eventIndex?:number }
type Point = { at: number; x: number; y: number }
type Timed = { at: number; event: EventRecord }
const buttons: Record<string,string> = {add:'Add to cart',cart:'Open cart',order:'Place demo order',note:'Gift message',home:'Keyform home'}

function indexControls(node: serializedNodeWithId, labels: Map<number,string>, depth = 0) {
  if (!node || depth > 128 || (node.type !== NodeType.Element && node.type !== NodeType.Document)) return
  if (!Array.isArray(node.childNodes)) return
  if (node.type === NodeType.Element && ['button','summary','input'].includes(node.tagName)) {
    const id = node.attributes?.id
    const name = typeof id === 'string' && Object.hasOwn(buttons,id) ? buttons[id] : node.attributes?.['aria-label']
    const first = node.childNodes[0]
    const label = name ?? (first?.type === NodeType.Text ? first.textContent : '')
    if (typeof label === 'string' && label.trim()) labels.set(node.id,label.trim().slice(0,40))
  }
  for (const child of node.childNodes) indexControls(child,labels,depth+1)
}

export function bounded(n: number, max: number) {
  return Math.min(max, Math.max(0, n))
}

// Mouse samples are batched. A sample can precede its containing event by hundreds of ms.
export function timeline(file: SessionFile) {
  const demo = file.format === 'ghosttrace-demo-v1'
  const duration = Math.max(1, file.durationMs)
  const frames: Timed[] = []
  const points: Point[] = []
  const clicks: Point[] = []
  const cues: Cue[] = []
  const labels = new Map<number,string>()
  const events = file.events.map((event,eventIndex)=>({event,eventIndex})).sort((a,b) => a.event.timestamp - b.event.timestamp)
  const snapshot = events.find(e => e.event.type === EventType.FullSnapshot)?.event
  let lastScroll = -Infinity, lastInput = -Infinity
  for (const {event,eventIndex} of events) {
    const { type, data } = event
    const at = bounded(event.timestamp - file.startedAt, duration)
    const issue = issueFrom(event)
    const timing=timingFrom(event)
    if (timing) cues.push({at,kind:'Timing',label:timingLabel(timing,false),timing,eventIndex})
    if (issue) cues.push({at,kind:'Issue',label:issueLabel(issue),issue,eventIndex})
    if (type === EventType.FullSnapshot || type === EventType.Meta) {
      // Render the initial document immediately, including on seek to zero.
      frames.push({at: event.timestamp <= (snapshot?.timestamp ?? 0) ? 0 : at, event})
      if (event === snapshot) cues.push({at:0, kind:'Snapshot', label:'Session start'})
      if (demo && type === EventType.FullSnapshot) indexControls(data.node as serializedNodeWithId,labels)
    }
    if (demo && type === EventType.Custom && data.tag === 'navigation') {
      const page = (data.payload as {page?:unknown} | null)?.page
      if (page === 'Product' || page === 'Cart' || page === 'Confirmation') cues.push({at,kind:'Page',label:page})
    }
    if (type !== EventType.IncrementalSnapshot) continue
    switch (data.source) {
      case Source.MouseMove:
      case Source.TouchMove:
      case Source.Drag:
        if (Array.isArray(data.positions)) for (const sample of data.positions) {
          if (Number.isFinite(sample?.x) && Number.isFinite(sample?.y) && Number.isFinite(sample?.timeOffset)) {
            points.push({x:sample.x,y:sample.y,at:bounded(at + sample.timeOffset, duration)})
          }
        }
        break
      case Source.MouseInteraction: {
        const {x,y} = data
        if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x + y)) break
        const point = {at,x,y}
        points.push(point)
        if (data.type === MouseInteractions.Click) {
          clicks.push(point)
          const label = typeof data.id === 'number' ? labels.get(data.id) : undefined
          cues.push({at,kind:'Click',label:label ?? ('Click at ' + Math.round(x) + ', ' + Math.round(y))})
        }
        break
      }
      case Source.Scroll:
        if (at - lastScroll > 700) cues.push({at,kind:'Scroll',label:'Scroll'})
        lastScroll = at
        frames.push({at,event})
        break
      case Source.Input:
        if (at - lastInput > 700) cues.push({at,kind:'Input',label:'Masked input'})
        lastInput = at
        frames.push({at,event})
        break
      case Source.Mutation: {
        if (demo && Array.isArray(data.adds)) for (const add of data.adds) indexControls(add?.node,labels)
        // Click and navigation are emitted before the observer reports their
        // DOM update. Land on the result when jumping to a cue while paused.
        const cue = cues.at(-1)
        if (cue && (cue.kind === 'Page' || cue.kind === 'Click') && at - cue.at <= 80) cue.at = at
        frames.push({at,event})
        break
      }
      case Source.ViewportResize:
        frames.push({at,event})
        break
    }
  }
  points.sort((a,b) => a.at - b.at)
  const issues = cues.filter(cue => cue.issue)
  return { frames, points, clicks, cues, issues, duration, demo }
}
export type Timeline = ReturnType<typeof timeline>

// Index of the last event at or before the playhead, including ties.
export function currentIndex(items: {at:number}[], time: number) {
  let lo = 0, hi = items.length
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (items[mid].at <= time) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

export function cursorAt(points: Point[], time: number) {
  const i = currentIndex(points,time)
  const a = points[i], b = points[i+1]
  if (!a || !b || b.at - a.at > 350) return a
  const t = (time-a.at) / (b.at-a.at)
  return {x:a.x + (b.x-a.x)*t, y:a.y + (b.y-a.y)*t}
}
