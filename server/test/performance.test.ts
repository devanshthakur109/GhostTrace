import test from 'node:test'
import {strict as assert} from 'node:assert'
import {percentile,splitMetrics,type Measurement} from '../../shared/performance.ts'

test('median handles even sample sizes, P95 uses nearest rank, missing data stays missing',()=>{
  assert.equal(percentile([],50),null)
  assert.equal(percentile([55,2,30,15],50),22.5)
  assert.equal(percentile(Array.from({length:20},(_,i)=>20-i),95),19)
  assert.equal(percentile([88,1370],95),1370)
})

test('one page per session, slow limit inclusive, longest request first',()=>{
  const row={id:'one',projectId:'demo',startedAt:0,timestamp:10,event:1}
  const page:Measurement={...row,metric:{kind:'Page',ttfb:25,dom:55,load:70,fcp:null}}
  const request=(duration:number):Measurement=>({...row,event:duration,metric:{
    kind:'Request',transport:'fetch',method:'GET',endpoint:'Same origin',status:200,duration,
  }})
  const {loads,calls,slow}=splitMetrics([page,page,{...page,id:'two'},request(1000),request(999),request(1250)],1000)
  assert.equal(loads.length,2)
  assert.equal(loads[0].metric.fcp,null)
  assert.equal(calls.length,3)
  assert.deepEqual(slow.map(x=>x.metric.duration),[1250,1000])
})
