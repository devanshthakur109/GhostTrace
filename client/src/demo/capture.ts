import { record } from '@rrweb/record'
import { captureDOM } from '../../../sdk/src/capture.ts'
import type { Exclusion } from '../../../sdk/src/privacy.ts'
import { EventType, IncrementalSource, MouseInteractions, type eventWithTime } from '@rrweb/types'

type Page = 'product' | 'bag' | 'complete'
const titles = { product: 'Product', bag: 'Cart', complete: 'Confirmation' }
let stop: (() => void) | undefined

export type Recorder = {
  start: (emit: (event: eventWithTime, label?: string) => void, exclude: Exclusion[]) => () => void
}
declare global {
  interface Window { ghostTraceDemo?: Recorder }
}

export function visit(page: Page) {
  if (stop) record.addCustomEvent('navigation', { page: titles[page] })
}

function labelFor(event: eventWithTime) {
  if (event.type !== EventType.IncrementalSnapshot || event.data.source !== IncrementalSource.MouseInteraction ||
      event.data.type !== MouseInteractions.Click) return
  const node = record.mirror.getNode(event.data.id)
  if (!(node instanceof Element)) return
  const target = node.closest('button,summary,input')
  if (!target) return
  if (target.matches('input')) return 'Gift message'
  if (target.matches('#cart')) return 'Cart'
  if (target.matches('#add')) return 'Add to cart'
  return target.getAttribute('aria-label') || target.textContent?.trim().slice(0, 46)
}

// This entry runs exclusively in demo.html. The parent has no rrweb listeners.
export function installRecorder(page: () => Page) {
  // Static hosts can redirect demo.html to the extensionless route.
  if (window.parent === window || !['/demo.html','/demo','/demo/'].includes(location.pathname)) return
  // Vite's style tag IDs can include absolute filesystem paths in development.
  for (const style of document.querySelectorAll('style[data-vite-dev-id]')) {
    style.removeAttribute('data-vite-dev-id')
  }
  window.ghostTraceDemo = {
    start(emit, exclude) {
      if (stop) throw new Error('A recording is already running.')
      let active = true
      const release = captureDOM(event => {
        if (active) emit(event, labelFor(event))
      }, true, undefined, exclude)
      stop = () => {
        if (!active) return
        active = false
        stop = undefined
        release()
      }
      visit(page())
      return stop
    },
  }
  window.addEventListener('pagehide', () => stop?.())
}
