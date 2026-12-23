import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Clock3, Gauge, Monitor, Play, RefreshCw, Timer } from 'lucide-react'
import type { Project } from '../../shared/workspace.ts'
import type { SessionFile } from '../../shared/sessions.ts'
import { samples, percentile, splitMetrics, type Measurement } from '../../shared/performance.ts'
import { slowMs } from '../../sdk/src/performance.ts'
import { Details } from './sessions.tsx'
import { message,request } from './api.ts'
import demo from './demo/timing.json?raw'
import './performance.css'

const fixture:SessionFile=JSON.parse(demo)
const example=samples(fixture.events,0).map(row=>({...row,id:'example',projectId:'example',startedAt:fixture.startedAt}))
const date=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
const format=(ms:number|null)=>ms===null?'—':ms.toLocaleString()+' ms'
const thresholds=[250,500,1000,2000,3000]
const modes=['Requests','Slow only','Page loads'] as const
type Mode=typeof modes[number]

function Results({records,projects,sample}:{records:Measurement[];projects:Project[];sample:boolean}) {
  const [threshold,setThreshold]=useState(slowMs)
  const [page,setPage]=useState(0)
  const [mode,setMode]=useState<Mode>(()=>records.some(x=>x.metric.kind==='Request')?'Requests':'Page loads')
  const {calls,loads,slow}=useMemo(()=>splitMetrics(records,threshold),[records,threshold])
  const rows=mode==='Requests'?calls:mode==='Slow only'?slow:loads
  const durations=calls.map(x=>x.metric.duration)
  const loadValues=loads.map(x=>x.metric.load)
  const metrics=[
    {title:'Page load',value:percentile(loadValues,50),color:'Lime',icon:Monitor,note:'Median · '+loads.length+' recorded'},
    {title:'Request time',value:percentile(durations,95),color:'Blue',icon:Activity,note:'P95 · '+calls.length+' requests'},
    {title:'Slow requests',value:slow.length,color:'Orange',icon:Timer,note:'At least '+format(threshold)},
  ]
  const navigation=[
    ['First byte',percentile(loads.map(x=>x.metric.ttfb),50)],
    ['First contentful paint',percentile(loads.flatMap(x=>x.metric.fcp===null?[]:[x.metric.fcp]),50)],
    ['DOM ready',percentile(loads.map(x=>x.metric.dom),50)],
    ['Page load',percentile(loadValues,50)],
  ] as const
  const max=Math.max(1,...navigation.map(([,value])=>value??0))
  const distribution=[
    {label:'Under 250 ms',count:durations.filter(d=>d<250).length},
    {label:'250–499 ms',count:durations.filter(d=>d>=250&&d<500).length},
    {label:'500–999 ms',count:durations.filter(d=>d>=500&&d<1000).length},
    {label:'1,000–1,999 ms',count:durations.filter(d=>d>=1000&&d<2000).length},
    {label:'2,000 ms or more',count:durations.filter(d=>d>=2000).length},
  ]
  const names=new Map(projects.map(p=>[p.id,p.name]))
  const base=sample?'#/performance/example':'#/performance'
  return <>
    <div className="stats">
      {metrics.map(({title,value,color,icon:Icon,note})=><div className={'panel stat c-'+color} key={title}>
        <span className="project-icon"><Icon size={20}/></span><div><span>{title}</span>
        <strong>{color==='Orange'?value:format(value)}</strong><small>{note}</small></div>
      </div>)}
    </div>
    <div className="speed-charts">
      <div className="panel speed-chart">
        <div className="speed-head"><h2>Page milestones</h2><span>Median from navigation</span></div>
        <div className="speed-bars">{navigation.map(([label,value])=><div key={label}>
          <span>{label}</span><div><i style={{width:(value??0)*100/max+'%'}}/></div>
          <b title={value===null?'Not reported by the browser':undefined}>{format(value)}</b>
        </div>)}</div>
      </div>
      <div className="panel speed-chart">
        <div className="speed-head"><h2>Request distribution</h2><span>{calls.length} total</span></div>
        <div className="speed-bars distribution-bars">{distribution.map(({label,count})=><div key={label}>
          <span>{label}</span><div><i style={{width:count*100/Math.max(1,calls.length)+'%'}}/></div><b>{count}</b>
        </div>)}</div>
      </div>
    </div>
    <div className="panel speed-table">
      <div className="speed-toolbar">
        <div className="speed-tabs">{modes.map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{setMode(m);setPage(0)}}>{m}</button>)}</div>
        <label className="sort"><Clock3 size={14}/><select value={threshold} aria-label="Slow request threshold" onChange={e=>{
          setThreshold(Number(e.target.value));setPage(0)
        }}>{thresholds.map(n=><option key={n} value={n}>Slow ≥ {format(n)}</option>)}</select><ChevronDown size={14}/></label>
      </div>
      <div className="speed-row speed-labels"><span>{mode==='Page loads'?'Session':'Request / Project'}</span>
        <span>{mode==='Page loads'?'First byte':'Status'}</span><span>Duration</span><span>Recorded</span><span>Replay</span></div>
      {!rows.length && <div className="speed-empty">{mode==='Slow only'?'No requests reached this threshold.':mode==='Requests'?'No request timings available.':'No page load timings available.'}</div>}
      {rows.slice(page*10,page*10+10).map(({metric,id,event,projectId,startedAt,timestamp})=>{
        const call=metric.kind==='Request'
        const elapsed=call?metric.duration:metric.load
        const failed=call && (metric.status===0 || metric.status>=400)
        const isSlow=call && elapsed>=threshold
        const title=call?metric.method+' '+metric.endpoint:'Page load'
        const name=sample?'Checkout example':names.get(projectId)??'Project'
        return <a key={id+'-'+event} className="speed-row" href={base+'/replay/'+id+'/'+event}>
          <span className="speed-name"><span className={'project-icon c-'+(isSlow?'Orange':call?'Blue':'Lime')}>{call?<Activity size={16}/>:<Monitor size={16}/>}</span>
            <span className="row-text"><strong title={title}>{title}</strong><span>{name} · {call?metric.transport+' · ':''}{id==='example'?'Demo':id.slice(0,8)}</span></span>
          </span>
          <span className={'speed-status '+(failed?'bad':'')}>{call?metric.status||'Failed':format(metric.ttfb)}</span>
          <span className={'elapsed-time '+(isSlow?'slow':'')}>{format(elapsed)}{isSlow&&<small>Slow</small>}</span>
          <time>{date.format(call?timestamp:startedAt)}</time>
          <span className="speed-play" aria-label="Replay"><Play size={14} fill="currentColor"/></span>
        </a>
      })}
      {rows.length>10 && <div className="session-pages"><span>Page {page+1} of {Math.ceil(rows.length/10)}</span>
        <button className="square" aria-label="Previous timings" disabled={page===0} onClick={()=>setPage(page-1)}><ChevronLeft size={16}/></button>
        <button className="square" aria-label="Next timings" disabled={(page+1)*10>=rows.length} onClick={()=>setPage(page+1)}><ChevronRight size={16}/></button>
      </div>}
    </div>
    <p className="speed-note">P95 is the time within which 95% of recorded requests completed. Fetch measures time to response headers. XHR measures time to completion. A dash means the browser supplied no value.{!sample && ' Older recordings include only failed requests.'}</p>
  </>
}

export function PerformancePage({sample,projects,replayId,eventIndex}:{
  sample:boolean;projects:Project[];replayId?:string;eventIndex:number
}) {
  const [days,setDays]=useState(7)
  const [project,setProject]=useState('')
  const [version,setVersion]=useState(0)
  const [records,setRecords]=useState<Measurement[]>()
  const [error,setError]=useState('')
  const refresh=()=>setVersion(x=>x+1)
  useEffect(()=>{
    if (sample) {setRecords(example);return}
    let active=true
    setError('')
    setRecords(undefined)
    const params=new URLSearchParams({days:String(days),project})
    void request<Measurement[]>('performance?'+params).then(data=>{if(active)setRecords(data)},err=>{if(active)setError(message(err))})
    return ()=>{active=false}
  },[days,project,version,sample])
  const close=()=>location.replace(sample?'#/performance/example':'#/performance')
  return <div className="performance">
    <div className="title-line">
      <div><h1>Performance</h1><p>{sample?'Local checkout example':'Saved page and API timings'} · <a href={sample?'#/performance':'#/performance/example'}>{sample?'View my data':'View example'} <ArrowRight size={13}/></a></p></div>
      {!sample&&<div className="analytics-filters">
        <label className="sort"><select value={project} aria-label="Performance project" onChange={e=>setProject(e.target.value)}>
          <option value="">All projects</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}{p.archived?' (archived)':''}</option>)}
        </select><ChevronDown size={15}/></label>
        <label className="sort"><select value={days} aria-label="Date range" onChange={e=>setDays(Number(e.target.value))}>
          {[7,30,90].map(n=><option key={n} value={n}>Last {n} days</option>)}
        </select><ChevronDown size={15}/></label>
        <button className="square" aria-label="Refresh performance" onClick={refresh}><RefreshCw size={16}/></button>
      </div>}
    </div>
    {error?<div className="group-empty"><span role="alert">{error}</span><button className="subtle" onClick={refresh}>Retry</button></div>:
    !records?<div className="quiet">Loading timings…</div>:records.length?<Results records={records} projects={projects} sample={sample}/>:
      <div className="panel empty"><Gauge size={34}/><h3>No timings in this range</h3>
        <p>Start a recording, add an item to the cart and select “Simulate slow API”. Wait for the estimate, then stop and save.</p>
        <a className="subtle" href="#/recorder">Open recorder</a>
      </div>}
    {replayId && <Details key={replayId+eventIndex} id={replayId} projects={projects} watching eventIndex={eventIndex}
      fromPerformance sampleFile={fixture} back={close} close={close} removed={close}/>}
  </div>
}
