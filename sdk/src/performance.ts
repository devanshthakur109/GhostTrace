import { endpoints, methods, type Issue } from './issues.ts'

export const timingTag = 'ghosttrace.timing.v1'
export const slowMs = 1000
export type PageTiming = {kind:'Page'; load:number; dom:number; ttfb:number; fcp:number|null}
export type RequestTiming = Omit<Extract<Issue,{kind:'Network'}>,'kind'> & {kind:'Request'}
export type Timing = PageTiming | RequestTiming

const validMs = (value:unknown,max=86400000) =>
  typeof value==='number' && Number.isInteger(value) && value>=0 && value<=max

export function timingFrom(event:{type:number;data:unknown}):Timing | undefined {
  const data = event.data as {tag?:unknown;payload?:Timing}
  if (event.type!==5 || data?.tag!==timingTag) return
  const p=data.payload
  if (!p || typeof p!=='object') return
  if (p.kind==='Page' && Object.keys(p).length===5 && validMs(p.load) && validMs(p.dom) && validMs(p.ttfb) &&
      p.ttfb<=p.dom && p.dom<=p.load && (p.fcp===null || validMs(p.fcp))) return p
  if (p.kind==='Request' && Object.keys(p).length===6 && (p.transport==='fetch' || p.transport==='XHR') &&
      endpoints.includes(p.endpoint) && methods.includes(p.method) && validMs(p.duration,180000) &&
      Number.isInteger(p.status) && p.status>=200 && p.status<400) return p
}

export function timingLabel(t:Timing,markSlow=true) {
  if (t.kind==='Page') return 'Page load · '+t.load+' ms'
  return (markSlow && t.duration>=slowMs?'Slow ':'')+t.method+' · '+t.duration+' ms'
}
