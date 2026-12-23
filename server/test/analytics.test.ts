import test from 'node:test'
import { strict as assert } from 'node:assert'
import { calendar,summarize,type IndexedRecording } from '../../shared/analytics.ts'
import type { Issue } from '../../sdk/src/issues.ts'

const now = new Date(2026,2,11,12).getTime()
const days = calendar(7,now)
const api:Issue = {kind:'Network',endpoint:'Same origin',method:'GET',transport:'fetch',status:503,duration:12}
function record(id:string,start:number,issue:Issue[],projectId='one'):IndexedRecording {
  return {id,projectId,startedAt:start,hits:issue.map((value,event)=>({event,timestamp:start+event,issue:value}))}
}

test('calendar includes empty days and groups by local session date with clean sessions in the denominator',()=>{
  const report=summarize([
    record('excluded',days[0]-1,[api]), record('included',days[0],[api]),
    record('clean',now,[]), record('future',now+1,[api]),
  ],days,now)
  assert.equal(report.sessions,2)
  assert.equal(report.affected,1)
  assert.equal(report.days.length,7)
  assert.equal(report.days[0].events,1)
  assert.equal(report.days[1].sessions,0)
  assert.equal(report.days[6].sessions,1)
  assert.ok(days.every(t=>new Date(t).getHours()===0))
})

test('group keys separate projects, methods, status codes, exception types and locations but ignore latency',()=>{
  const error:Issue={kind:'JavaScript',name:'TypeError',message:null,frames:['app.js:1:2']}
  const report=summarize([
    record('a',now-200,[api,{...api,duration:8},{...api,method:'POST'},{...api,status:404}]),
    record('b',now-50,[api,error,{...error,kind:'Promise'},{...error,frames:['app.js:1:5']}]),
    record('c',now-100,[api],'two'),
  ],days,now)
  assert.equal(report.events,9)
  assert.equal(report.affected,3)
  assert.equal(report.groups.length,7)
  assert.equal(report.groups[0].events,3)
  assert.deepEqual(report.groups[0].sessions.map(s=>s.id),['b','a'])
  assert.equal(report.groups[0].first,now-200)
  assert.equal(report.groups[0].last,now-50)
})
