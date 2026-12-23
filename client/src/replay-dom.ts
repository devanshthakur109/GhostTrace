import { EventType, IncrementalSource as Source, NodeType, type serializedNodeWithId, type mutationData, type fullSnapshotEvent } from '@rrweb/types'
import type { EventRecord } from '../../shared/sessions.ts'
import type { Timeline } from './replay-timeline.ts'
import storeStyle from './demo/store.css?inline'

// An imported recording is data, never an HTML document. Only create inert, known
// elements in the sandbox. Never copy source CSS, URLs, handlers or field values.
const elements = new Set(('div span p h1 h2 h3 h4 h5 h6 small strong b em i code pre time br hr header main aside ' +
  'article section nav footer ul ol li label button details summary input textarea select option table thead tbody tr th td img').split(' '))
const discard = new Set(['head','script','style','link','meta','base','object','embed','iframe','template','noscript','audio','video','source'])
const demoAttributes = new Set(['id','class','aria-pressed','aria-label','placeholder','alt'])
const sdkStyle = `
  * {box-sizing:border-box}
  html {background:#f7f8fa;color:#9da9bb;font:16px system-ui}
  body {margin:18px}
  div,section,article,header,main,li,nav,footer {border:1px solid #dee4ec;border-radius:9px;padding:8px;margin:6px 0;background:#fff}
  button,input,textarea,select {background:#eaedf5;color:#8290a3;padding:8px;border:0;border-radius:6px;margin:4px}
`
const sharedStyle = `
  html {scroll-behavior:auto;overflow-anchor:none}
  [hidden] {display:none!important}
  [data-private] {margin:20px 0;display:grid;place-items:center;background:repeating-linear-gradient(-45deg,#ebedf1,#ebedf1 6px,#f2f4f7 6px,#f2f4f7 12px);height:74px;border-radius:9px}
  [data-private]::after {content:"Private content";color:#58606c;font:12px system-ui}
`

function attributes(el: Element, attrs: Record<string, unknown>, demo: boolean) {
  for (const [key,value] of Object.entries(attrs)) {
    if (key === 'hidden' || key === 'open' || key === 'disabled') {
      el.toggleAttribute(key,value !== null && value !== false)
    } else if (demo && demoAttributes.has(key)) {
      if (value === null) el.removeAttribute(key)
      else if (typeof value === 'string') el.setAttribute(key, value.slice(0,250))
    } else if (demo && el.namespaceURI === 'http://www.w3.org/2000/svg' && typeof value === 'string') {
      if ((key === 'fill' || key === 'stroke') && (value === 'none' || value === 'currentColor')) el.setAttribute(key,value)
      if (['d','width','height','viewBox','stroke-width'].includes(key) && /^[MmLlHhVvCcSsQqTtAaZz0-9., -]{1,500}$/.test(value)) {
        el.setAttribute(key,value)
      }
    }
  }
}

function dimension(n: unknown, fallback: number) {
  return typeof n === 'number' && n > 0 && n <= 8192 ? Math.round(n) : fallback
}

export function createReplay(frame: HTMLIFrameElement, track: Timeline) {
  const doc = frame.contentDocument!
  const nodes = new Map<number, Node>()
  let index = 0, ready = false, count = 0
  const style = doc.createElement('style')
  style.textContent = (track.demo ? storeStyle : sdkStyle) + sharedStyle
  doc.head.replaceChildren(style)
  const text = (value: unknown) => typeof value !== 'string' ? '' : track.demo || !value.trim() ? value : '***'

  function build(source: serializedNodeWithId, depth = 0): Node | undefined {
    if (depth > 128 || ++count > 30000) throw new Error('Snapshot exceeds display limits')
    let node: Node
    if (source.type === NodeType.Text) {
      node = doc.createTextNode(text(source.textContent))
    } else if (source.type === NodeType.Element) {
      const tag = source.tagName.toLowerCase()
      if (discard.has(tag)) return
      const blockedField = ['input','textarea','select'].includes(tag) && 'rr_height' in source.attributes
      const el = blockedField ? doc.createElement('div') : track.demo && (tag === 'path' || tag === 'svg')
        ? doc.createElementNS('http://www.w3.org/2000/svg',tag)
        : doc.createElement(elements.has(tag) ? tag : 'div')
      attributes(el,source.attributes,track.demo)
      if (tag === 'img' && el.id === 'board') el.setAttribute('src','/board.svg')
      if (el.classList.contains('rr-block') || 'rr_height' in source.attributes) {
        el.setAttribute('data-private','')
      } else {
        for (const child of source.childNodes) {
          const item = build(child,depth + 1)
          if (item) el.append(item)
        }
      }
      node = el
    } else return
    nodes.set(source.id,node)
    return node
  }

  function snapshot({node,initialOffset}: fullSnapshotEvent['data']) {
    if (node.type !== NodeType.Document) throw new Error('Missing document')
    const html = node.childNodes.find(n => n.type === NodeType.Element && n.tagName === 'html')
    const body = html?.type === NodeType.Element && html.childNodes.find(n => n.type === NodeType.Element && n.tagName === 'body')
    if (!body || body.type !== NodeType.Element || !html) throw new Error('Missing body')
    nodes.clear()
    count = 0
    nodes.set(node.id,doc)
    nodes.set(html.id,doc.documentElement)
    nodes.set(body.id,doc.body)
    doc.body.replaceChildren()
    for (const child of body.childNodes) {
      const item = build(child)
      if (item) doc.body.append(item)
    }
    doc.defaultView?.scrollTo(initialOffset?.left ?? 0,initialOffset?.top ?? 0)
    ready = true
  }

  function mutate(data: mutationData) {
    for (const {id} of data.removes) {
      const el = nodes.get(id)
      if (el && el !== doc.body && doc.body.contains(el)) el.parentNode?.removeChild(el)
      nodes.delete(id)
    }
    for (const {node,parentId,nextId} of data.adds) {
      const parent = nodes.get(parentId)
      if (!parent || !doc.body.contains(parent)) continue
      const next = nextId == null ? null : nodes.get(nextId)
      const item = build(node)
      if (item) parent.insertBefore(item,next?.parentNode === parent ? next : null)
    }
    for (const {id,value} of data.texts) {
      const target = nodes.get(id)
      if (target?.nodeType === Node.TEXT_NODE) target.nodeValue = text(value)
    }
    for (const change of data.attributes) {
      const el = nodes.get(change.id)
      if (el?.nodeType === Node.ELEMENT_NODE) attributes(el as Element,change.attributes,track.demo)
    }
  }

  function apply({type,data}: EventRecord) {
    if (type === EventType.Meta || data.source === Source.ViewportResize) {
      frame.width = String(dimension(data.width,1024))
      frame.height = String(dimension(data.height,720))
    } else if (type === EventType.FullSnapshot) {
      snapshot(data as fullSnapshotEvent['data'])
    } else if (ready && data.source === Source.Mutation) {
      mutate(data as mutationData)
    } else if (ready && data.source === Source.Scroll) {
      const target = nodes.get(Number(data.id))
      if (typeof data.x !== 'number' || typeof data.y !== 'number') return
      if (target === doc || target === doc.documentElement || target === doc.body) doc.defaultView?.scrollTo(data.x,data.y)
      else if (target?.nodeType === Node.ELEMENT_NODE) (target as Element).scrollTo(data.x,data.y)
    } else if (ready && data.source === Source.Input) {
      const target = nodes.get(Number(data.id))
      if (target?.nodeName === 'INPUT' || target?.nodeName === 'TEXTAREA') {
        (target as HTMLInputElement).value = data.text ? '***' : ''
      }
    }
  }

  // Forward playback applies only new deltas. Rewind starts from the immutable snapshot.
  return (time: number) => {
    if (index && track.frames[index-1].at > time) {
      index = 0
      ready = false
    }
    while (index < track.frames.length && track.frames[index].at <= time) {
      apply(track.frames[index++].event)
    }
    if (!ready) throw new Error('No usable snapshot')
  }
}
