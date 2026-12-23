import { issueFrom, type Issue } from '../sdk/src/issues.ts'
import type { EventRecord } from './sessions.ts'

export type Hit = { event: number; timestamp: number; issue: Issue }
export type IndexedRecording = { id:string; projectId:string; startedAt:number; hits:Hit[] }
export type Affected = { id:string; startedAt:number; event:number; count:number; first:number; last:number }
export type Group = {
  key:string; projectId:string; kind:Issue['kind']; title:string; detail:string
  events:number; first:number; last:number; sessions:Affected[]
}
export type Day = { start:number; events:number; sessions:number; affected:number }
export type Analytics = { days:Day[]; groups:Group[]; events:number; sessions:number; affected:number }

export function indexBatch(events:EventRecord[], sequence:number) {
  const hits:Hit[] = []
  events.forEach((event,i) => {
    const issue = issueFrom(event)
    if (issue) hits.push({event:sequence*200+i,timestamp:event.timestamp,issue})
  })
  return hits
}

// Match only fields captured by the privacy-safe diagnostics schema. Request
// latency, event timestamp and session identity should never split a group.
function describe(issue:Issue) {
  if (issue.kind === 'Network') return {
    title:issue.method+' '+issue.endpoint,
    detail:(issue.status ? 'HTTP '+issue.status : 'No response')+' · '+issue.transport,
  }
  const name = issue.kind === 'Console' ? 'console.error' : issue.name
  return {
    title:issue.message || name,
    detail:[issue.kind === 'Console' ? issue.name : (issue.message ? name : ''),issue.frames[0]].filter(Boolean).join(' · ') || 'Location unavailable',
  }
}

export function groupIdentity(projectId:string,issue:Issue) {
  const {title,detail}=describe(issue)
  return {title,detail,key:JSON.stringify([projectId,issue.kind,title,detail])}
}

export function calendar(count:number, now:number) {
  const date = new Date(now)
  date.setHours(0,0,0,0)
  return Array.from({length:count},(_,i) => new Date(date.getFullYear(),date.getMonth(),date.getDate()+i+1-count).getTime())
}

// Bucket by recording start in local calendar days, including days with no recordings.
export function summarize(records:IndexedRecording[], starts:number[], now:number):Analytics {
  const days = starts.map(start => ({start,events:0,sessions:0,affected:0}))
  const groups = new Map<string,Group>()
  let events = 0, affected = 0, sessions = 0
  for (const record of records) {
    const {id,projectId,hits,startedAt} = record
    if (startedAt > now) continue
    const day = days.findLast(d => d.start <= startedAt)
    if (!day) continue
    sessions++
    day.sessions++
    if (!hits.length) continue
    affected++
    day.affected++
    day.events += hits.length
    events += hits.length
    const matches = new Map<string,Affected>()
    for (const {event,issue,timestamp} of hits) {
      const {title,detail,key} = groupIdentity(projectId,issue)
      let group = groups.get(key)
      if (!group) {
        group = {key,projectId,kind:issue.kind,title,detail,events:0,first:timestamp,last:timestamp,sessions:[]}
        groups.set(key,group)
      }
      group.events++
      group.first = Math.min(group.first,timestamp)
      group.last = Math.max(group.last,timestamp)
      let match = matches.get(key)
      if (!match) {
        match = {id,startedAt,event,count:0,first:timestamp,last:timestamp}
        matches.set(key,match)
        group.sessions.push(match)
      }
      match.count++
      if (timestamp < match.first) { match.first = timestamp; match.event = event }
      match.last = Math.max(match.last,timestamp)
    }
  }
  for (const group of groups.values()) group.sessions.sort((a,b) => b.last-a.last)
  return {days,groups:[...groups.values()].sort((a,b) => b.events-a.events || b.last-a.last),events,sessions,affected}
}
