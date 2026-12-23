import { useEffect, useState } from 'react'
import {
  Activity, ChevronDown, ChevronRight, ChevronLeft, Layers, Play, RefreshCw,
  Search, Terminal, TriangleAlert, Unplug, Waypoints, ChartColumn, type LucideIcon,
} from 'lucide-react'
import { calendar, indexBatch, summarize, type Analytics, type Day, type Group, type IndexedRecording } from '../../shared/analytics.ts'
import type { Project } from '../../shared/workspace.ts'
import { message, request } from './api.ts'
import { Details, exampleFile } from './sessions.tsx'
import { clock } from './recording.ts'
import './analytics.css'

const dayLabel = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'})
const stamp = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
const kinds = ['Network','JavaScript','Console','Promise'] as const
const icons = { Network:Unplug, JavaScript:TriangleAlert, Console:Terminal, Promise:Waypoints }
const count = (n:number) => n.toLocaleString()

// The example is opt-in and can never write to the library. Replays point to
// representative events in the fixed Keyform recording, not synthetic session IDs.
export function exampleAnalytics(length:number) {
  const now = Date.now()
  const days = calendar(length,now)
  const signals = indexBatch(exampleFile.events,0)
  const records:IndexedRecording[] = []
  days.forEach((start,i) => {
    const age = length-1-i
    const failures = [7,12,5,9,3,6,4,7,2,1,8,3,12,6,5,2,9][age%17]
    const total = 24 + (age*7)%15
    const span = Math.max(0,(days[i+1] ?? now)-start-6000)
    for (let n=0;n<total;n++) {
      const startedAt = start+Math.floor(span*n/total)
      const hits = n >= failures ? [] : signals.filter(({issue}) =>
        issue.kind === 'Network' || (issue.kind === 'Console' ? n%2===0 : n%3===0))
        .map(hit => ({...hit,timestamp:startedAt+hit.timestamp-exampleFile.startedAt}))
      // Model a second network failure on some of the simulated checkout attempts.
      if (hits.length && n%4===0) hits.push({...hits[0],timestamp:hits[0].timestamp+500})
      records.push({projectId:'example',id:i+'-'+n,startedAt,hits})
    }
  })
  return summarize(records,days,now)
}

function Stat({name,value,note,Icon,tone}: {name:string;value:number;note:string;Icon:LucideIcon;tone:string}) {
  return <div className={'panel stat c-'+tone}>
    <span className="project-icon"><Icon size={20}/></span>
    <div><span>{name}</span><strong>{count(value)}</strong><small>{note}</small></div>
  </div>
}

function Trends({days}:{days:Day[]}) {
  const [hover,setHover] = useState<number>()
  const peak = Math.max(1,...days.map(d=>d.events))
  const step = Math.ceil(peak/4)
  const top = step*4
  const selected = hover == null ? undefined : days[hover]
  return <section className="panel trends">
    <div className="chart-title"><h2>Daily activity</h2>
      <span><i/>Occurrences</span><span><i/>Affected sessions</span>
    </div>
    <div className="trend-plot" onMouseLeave={()=>setHover(undefined)}>
      {[0,1,2,3,4].map(n=><div className="guide-line" key={n} style={{bottom:n*25+'%'}}><span>{count(step*n)}</span></div>)}
      {days.map(({start,events,affected},i)=>{
        const label=dayLabel.format(start)
        const show = days.length===7 || [0,1,2,3,4].some(v=>Math.round((days.length-1)*v/4)===i)
        return <button type="button" key={start} className="day-bars" aria-label={label+', '+events+' occurrences, '+affected+' affected sessions'}
          onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(undefined)} onClick={()=>setHover(i)}>
          <i style={{height:events/top*100+'%'}}/><i style={{height:affected/top*100+'%'}}/>
          {show && <small className={i===0 || i===days.length-1 || i===Math.round((days.length-1)/2) ? '' : 'compact-hide'}>{label}</small>}
        </button>
      })}
      {selected && <div className="day-info" style={{left:'clamp(0px, '+(100*(hover!+.5)/days.length)+'% - 77px, 100% - 154px)'}}>
        <strong>{dayLabel.format(selected.start)}</strong>
        <span>{count(selected.events)} occurrences</span><span>{count(selected.affected)} of {count(selected.sessions)} sessions</span>
      </div>}
    </div>
  </section>
}

function Breakdown({data}:{data:Analytics}) {
  let offset=0
  const parts = kinds.map(kind=>{
    const total=data.groups.filter(g=>g.kind===kind).reduce((n,g)=>n+g.events,0)
    const start=offset
    offset+=total/Math.max(data.events,1)*100
    return {kind,total,segment:'var(--'+kind+') '+start+'% '+offset+'%'}
  })
  return <section className="panel breakdown-chart">
    <div className="chart-title"><h2>By error type</h2></div>
    <div className="ring-row">
      <div className="issue-ring" style={{background:data.events ? 'conic-gradient('+parts.map(p=>p.segment).join(',')+')' : 'var(--line)'}}>
        <div><strong>{count(data.events)}</strong><span>Events</span></div>
      </div>
      <div className="ring-legend">
        {parts.map(p=><div key={p.kind}><i className={'t-'+p.kind}/>{p.kind}<strong>{count(p.total)}</strong></div>)}
      </div>
    </div>
  </section>
}

function GroupSessions({group,sample}:{group:Group;sample:boolean}) {
  const [limit,setLimit]=useState(5)
  const first=group.sessions[0]
  return <div className="matches">
    <div className="match-head">
      <span>First seen <b>{stamp.format(group.first)}</b></span>
      <span>Last seen <b>{stamp.format(group.last)}</b></span>
      <a className="subtle" href={'#/issues/'+(sample?'example/example':first.id)+'/'+first.event}>Manage issue</a>
      {sample && <a className="subtle" href={'#/analytics/example/replay/example/'+first.event}><Play size={14}/>Replay example</a>}
    </div>
    {!sample && <>
      {group.sessions.slice(0,limit).map(session => <a key={session.id} className="match" href={'#/analytics/replay/'+session.id+'/'+session.event}>
        <span>{session.id.slice(0,8)}</span><time>{stamp.format(session.startedAt)}</time>
        <span>{count(session.count)} {session.count===1?'event':'events'}</span>
        <b><Play size={13}/>Replay at {clock(Math.max(0,session.first-session.startedAt))}</b>
      </a>)}
      {group.sessions.length>limit && <button className="show-more" onClick={()=>setLimit(n=>n+10)}>Show more sessions</button>}
    </>}
  </div>
}

function Groups({data,projects,sample}:{data:Analytics;projects:Project[];sample:boolean}) {
  const [search,setSearch]=useState('')
  const [kind,setKind]=useState('')
  const [sort,setSort]=useState('events')
  const [selected,setSelected]=useState('')
  const [page,setPage]=useState(0)
  const names=new Map(projects.map(p=>[p.id,p.name]))
  const project=(g:Group)=>sample?'Checkout example':names.get(g.projectId) ?? 'Project'
  const results=data.groups.filter(g=>(!kind || g.kind===kind) &&
    [g.title,g.detail,g.kind,project(g)].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  if (sort==='recent') results.sort((a,b)=>b.last-a.last)
  if (sort==='affected') results.sort((a,b)=>b.sessions.length-a.sessions.length)
  const reset=()=>{setPage(0);setSelected('')}
  return <section className="panel groups">
    <div className="group-tools">
      <h2>Issue groups <small>{count(results.length)}</small></h2>
      <label className="entry"><Search size={15}/><input type="search" aria-label="Search issues" placeholder="Search issues" value={search} onChange={e=>{reset();setSearch(e.target.value)}}/></label>
      <label className="sort"><select aria-label="Error type" value={kind} onChange={e=>{reset();setKind(e.target.value)}}>
        <option value="">All types</option>{kinds.map(k=><option key={k}>{k}</option>)}
      </select><ChevronDown size={14}/></label>
      <label className="sort"><select aria-label="Sort issues" value={sort} onChange={e=>{reset();setSort(e.target.value)}}>
        <option value="events">Most frequent</option><option value="affected">Most sessions</option><option value="recent">Last seen</option>
      </select><ChevronDown size={14}/></label>
    </div>
    {results.length ? <>
      <div className="group-line group-labels"><span>Issue / Project</span><span>Occurrences</span><span>Sessions</span><span>Last seen</span></div>
      {results.slice(page*10,page*10+10).map(group=>{
        const Icon=icons[group.kind]
        const open=selected===group.key
        return <div className="group-block" key={group.key}>
          <button className="group-line" aria-expanded={open} onClick={()=>setSelected(open?'':group.key)}>
            <span className="issue-title"><span className={'type-icon t-'+group.kind}><Icon size={16}/></span>
              <span className="row-text"><strong title={group.title}>{group.title}</strong>
                <span>{project(group)} · {group.kind} · {group.detail}</span></span>
            </span>
            <span>{count(group.events)}<small> events</small></span><span>{count(group.sessions.length)}<small> sessions</small></span>
            <time>{stamp.format(group.last)}</time>{open?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
          </button>
          {open && <GroupSessions group={group} sample={sample}/>}
        </div>
      })}
      {results.length>10 && <div className="session-pages"><span>Page {page+1} of {Math.ceil(results.length/10)}</span>
        <button className="square" aria-label="Previous issue groups" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft size={17}/></button>
        <button className="square" aria-label="Next issue groups" disabled={(page+1)*10>=results.length} onClick={()=>setPage(page+1)}><ChevronRight size={17}/></button>
      </div>}
    </> : <div className="group-empty">No matching issues<button className="subtle" onClick={()=>{reset();setKind('');setSearch('')}}>Clear filters</button></div>}
  </section>
}

export function AnalyticsPage({projects,sample,replayId,eventIndex}:{
  projects:Project[];sample:boolean;replayId?:string;eventIndex:number
}) {
  const [days,setDays] = useState(7)
  const [project,setProject] = useState('')
  const [version,setVersion] = useState(0)
  const [data,setData] = useState<Analytics>()
  const [error,setError] = useState('')
  const refresh=()=>setVersion(v=>v+1)
  useEffect(()=>{
    let valid=true
    setError('')
    if (sample) {setData(exampleAnalytics(days));return}
    setData(undefined)
    const params=new URLSearchParams({project,days:String(days)})
    void request<Analytics>('analytics?'+params).then(result=>{if(valid)setData(result)},err=>{if(valid)setError(message(err))})
    return ()=>{valid=false}
  },[project,days,version,sample])
  const close=()=>location.replace(sample?'#/analytics/example':'#/analytics')
  return <div className="analytics">
    <div className="title-line">
      <div><h1>Issue analytics</h1><p>{sample?'Simulated checkout activity': 'Based on saved sessions'} · <a href={sample?'#/analytics':'#/analytics/example'}>{sample?'View my data':'View example'}</a></p></div>
      <div className="analytics-filters">
        {!sample && <label className="sort"><select aria-label="Analytics project" value={project} onChange={e=>setProject(e.target.value)}>
          <option value="">All projects</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}{p.archived?' (archived)':''}</option>)}
        </select><ChevronDown size={15}/></label>}
        <label className="sort"><select aria-label="Date range" value={days} onChange={e=>setDays(Number(e.target.value))}>
          {[7,30,90].map(n=><option value={n} key={n}>Last {n} days</option>)}
        </select><ChevronDown size={15}/></label>
        {!sample && <button className="square" aria-label="Refresh analytics" title="Refresh analytics" onClick={refresh}><RefreshCw size={16}/></button>}
      </div>
    </div>
    {error ? <div className="group-empty"><span role="alert">{error}</span><button className="subtle" onClick={refresh}>Retry</button></div> :
    !data ? <div className="quiet">Loading analytics…</div> : <>
      <div className="stats">
        <Stat name="Occurrences" value={data.events} note="Recorded errors" Icon={Activity} tone="Lime"/>
        <Stat name="Issue groups" value={data.groups.length} note="Distinct patterns" Icon={Layers} tone="Violet"/>
        <Stat name="Affected sessions" value={data.affected} note={data.sessions ? 'Of '+count(data.sessions)+' · '+(100*data.affected/data.sessions).toFixed(1)+'%' : 'No sessions'} Icon={TriangleAlert} tone="Orange"/>
      </div>
      {data.events ? <>
        <div className="analytics-charts"><Trends days={data.days}/><Breakdown data={data}/></div>
        <Groups data={data} projects={projects} sample={sample}/>
      </> : <div className="panel empty">
        <ChartColumn size={32}/><h3>{data.sessions?'No issues recorded':'No sessions in this range'}</h3>
        <p>Record a checkout, select “Simulate failure” in the cart, then save the session.</p>
        <div><a className="subtle" href="#/recorder">Open recorder</a><a className="primary" href="#/analytics/example">Explore example</a></div>
      </div>}
    </>}
    {replayId && <Details key={replayId+eventIndex} projects={projects} id={replayId} eventIndex={eventIndex} watching back={close} close={close} removed={close}/>}
  </div>
}
