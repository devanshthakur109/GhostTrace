import { timingFrom, type Timing, type RequestTiming, type PageTiming } from '../sdk/src/performance.ts'
import type { EventRecord } from './sessions.ts'
import type { Hit } from './analytics.ts'

export type Sample = {event:number;timestamp:number;metric:Timing}
export type Measurement = Sample & {id:string;projectId:string;startedAt:number}
export type Call = Measurement & {metric:RequestTiming}
export type Load = Measurement & {metric:PageTiming}

export function samples(events:EventRecord[],sequence:number):Sample[] {
  const result:Sample[]=[]
  events.forEach((event,i)=>{
    const metric=timingFrom(event)
    if (metric) result.push({metric,timestamp:event.timestamp,event:sequence*200+i})
  })
  return result
}

// Old diagnostic batches contain failed requests only. Keep their rows
// inspectable and make it clear that their sample coverage is incomplete.
export function combine(samples:Sample[],issues:Hit[]) {
  const result=samples.slice()
  for (const {event,timestamp,issue} of issues) {
    if (issue.kind==='Network') result.push({event,timestamp,metric:{...issue,kind:'Request'}})
  }
  return result
}

export function percentile(values:number[],percent:number) {
  if (!values.length) return null
  const sorted=values.slice().sort((a,b)=>a-b)
  if (percent===50 && sorted.length%2===0) {
    const middle=sorted.length/2
    return (sorted[middle-1]+sorted[middle])/2
  }
  return sorted[Math.max(0,Math.ceil(sorted.length*percent/100)-1)]
}

export function splitMetrics(records:Measurement[],threshold:number) {
  const loads:Load[]=[]
  const calls:Call[]=[]
  const seen=new Set<string>()
  for (const row of records) {
    if (row.metric.kind==='Request') calls.push({...row,metric:row.metric})
    else if (!seen.has(row.id)) {
      loads.push({...row,metric:row.metric})
      seen.add(row.id)
    }
  }
  calls.sort((a,b)=>b.metric.duration-a.metric.duration || b.timestamp-a.timestamp)
  loads.sort((a,b)=>b.metric.load-a.metric.load || b.startedAt-a.startedAt)
  const slow=calls.filter(c=>c.metric.duration>=threshold)
  return {loads,calls,slow}
}
