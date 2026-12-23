import { record } from '@rrweb/record'
import { observeIssues } from './diagnostics.ts'
import { issueTag } from './issues.ts'
import { observeNavigation } from './navigation.ts'
import type { Exclusion } from './privacy.ts'
import { timingTag, type Timing } from './performance.ts'
import { EventType, IncrementalSource, type eventWithTime } from '@rrweb/types'

const allowed = new Set(['width', 'height', 'colspan', 'rowspan', 'hidden', 'disabled', 'rr_width', 'rr_height'])
const sources = new Set<number>([
  IncrementalSource.Mutation, IncrementalSource.MouseInteraction, IncrementalSource.MouseMove,
  IncrementalSource.TouchMove, IncrementalSource.Scroll, IncrementalSource.ViewportResize,
  IncrementalSource.Input, IncrementalSource.Drag,
])

// The public SDK records structural changes only. Do not pass arbitrary text,
// URL parameters, data attributes, embedded styles or field contents to sinks.
function clean(event: eventWithTime): eventWithTime | null {
  if (event.type === EventType.Meta) {
    return { ...event, data: { ...event.data, href: location.origin + '/' } }
  }
  if (event.type === EventType.IncrementalSnapshot && !sources.has(event.data.source)) return null
  if (event.type !== EventType.IncrementalSnapshot && event.type !== EventType.FullSnapshot &&
      event.type !== EventType.Load && event.type !== EventType.DomContentLoaded) return null

  // Clone instead of mutating rrweb's internal mirror.
  return JSON.parse(JSON.stringify(event, (key, value) => {
    if (key === 'textContent' || key === 'text' || key === 'value') return value == null || value === '' ? value : '***'
    if (key === 'attributes' && value && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).filter(([name, v]) => allowed.has(name) &&
        (v === null || typeof v === 'boolean' || /^\d{0,6}(\.\d+)?(px|%)?$/.test(String(v)))))
    }
    return value
  })) as eventWithTime
}

let running = false
const pointerSources = new Set<number>([IncrementalSource.MouseInteraction, IncrementalSource.MouseMove,
  IncrementalSource.TouchMove, IncrementalSource.Drag])

export function captureDOM(emit: (event: eventWithTime) => void, demo = false, muted = () => false, exclude: Exclusion[] = []) {
  if (running) throw new Error('Only one recorder can run on a page at a time.')
  if (document.readyState === 'loading') throw new Error('Wait until DOMContentLoaded to start.')
  running = true
  let active = true
  const forms = exclude.includes('forms')
  const pointer = exclude.includes('pointer')
  const diagnostics = !exclude.includes('diagnostics')
  try {
    const release = record({
      emit(event: eventWithTime) {
        if (!active) return
        if (event.type === EventType.IncrementalSnapshot &&
            ((forms && event.data.source === IncrementalSource.Input) ||
             (pointer && pointerSources.has(event.data.source)))) return
        const safe = demo ? event : clean(event)
        if (safe) emit(safe)
      },
      maskAllInputs: true,
      maskInputFn: () => '***',
      blockClass: 'rr-block',
      blockSelector: '[data-gt-private], [contenteditable], iframe, object, embed, input[type="password"], input[type="hidden"]' +
        (forms ? ', input, textarea, select' : ''),
      maskTextSelector: demo ? undefined : 'body',
      maskTextFn: () => '***',
      inlineStylesheet: demo,
      recordCanvas: false,
      recordCrossOriginIframes: false,
      slimDOMOptions: { script: true, comment: true },
      sampling: { mousemove: pointer ? false : 80, mouseInteraction: pointer ? false : undefined, scroll: 100 },
    })
    if (!release) throw new Error('Recorder could not start.')
    const timing = (payload:Timing) => {
      if (active) emit({type:EventType.Custom,timestamp:Date.now(),data:{tag:timingTag,payload}})
    }
    const stopNavigation=diagnostics ? observeNavigation(timing) : undefined
    const disconnect = diagnostics ? observeIssues(payload => {
      if (active) emit({type:EventType.Custom,timestamp:Date.now(),data:{tag:issueTag,payload}})
    }, demo, muted, timing) : undefined
    return () => {
      if (!active) return
      active = false
      stopNavigation?.()
      disconnect?.()
      running = false
      release()
    }
  } catch (error) {
    running = false
    active = false
    throw error
  }
}
