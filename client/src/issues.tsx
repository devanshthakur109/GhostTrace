import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpDown, Check, CheckCircle2, ChevronDown, Circle, CircleDashed, Clock3, ListChecks,
  NotebookPen, Play, RefreshCw, Save, Search, TriangleAlert,
} from 'lucide-react'
import { initialState, statuses, priorities, noteLimit, type ManagedGroup, type IssueState } from '../../shared/management.ts'
import type { Project } from '../../shared/workspace.ts'
import type { Affected } from '../../shared/analytics.ts'
import { message, request, RequestFailure } from './api.ts'
import { exampleAnalytics } from './analytics.tsx'
import { Details } from './sessions.tsx'
import { clock } from './recording.ts'
import './issues.css'

const date = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
const stateIcon = {Open:Circle,'In Progress':CircleDashed,Resolved:CheckCircle2}
const rank = (value:IssueState['priority'])=>priorities.indexOf(value)
const same = (a:IssueState,b:IssueState)=>a.status===b.status && a.priority===b.priority && a.notes===b.notes
const hasReturned = (g:ManagedGroup)=>g.state.status==='Resolved' && g.state.updatedAt!==null && g.last>g.state.updatedAt

function exampleGroups():ManagedGroup[] {
  return exampleAnalytics(7).groups.map(g=>{
    const state = initialState()
    if (g.kind==='Network') {
      state.priority='High'
      state.notes='Checkout returns HTTP 503 after adding a second item. Check the service logs and retry the same cart before closing this issue.'
    } else if (g.kind==='JavaScript') {
      state.status='In Progress'
      state.notes='Check the response before reading the confirmation details.'
    } else {
      state.status='Resolved'
      state.priority='Low'
    }
    return {...g,state}
  })
}

function Priority({value}:{value:IssueState['priority']}) {
  return <span className={'priority-tag rank-'+rank(value)}><span aria-hidden="true"><i/><i/><i/></span>{value}</span>
}

function Status({value}:{value:IssueState['status']}) {
  const Icon=stateIcon[value]
  return <span className={'status-tag status-'+statuses.indexOf(value)}><Icon size={13}/>{value}</span>
}

function Occurrences({group,sample,play}:{group:ManagedGroup;sample:boolean;play:(session:Affected)=>void}) {
  const [limit,setLimit]=useState(4)
  return <div className="issue-sessions">
    <div className="issue-subhead"><Clock3 size={15}/>First seen {date.format(group.first)} · Last seen {date.format(group.last)}</div>
    {!sample && <details>
      <summary>View affected sessions ({group.sessions.length})</summary>
      {group.sessions.slice(0,limit).map(s=><button key={s.id} onClick={()=>play(s)}>
        <span>{s.id.slice(0,8)}</span><time>{date.format(s.startedAt)}</time>
        <b><Play size={12}/>{clock(Math.max(0,s.first-s.startedAt))}</b>
      </button>)}
      {limit<group.sessions.length && <button onClick={()=>setLimit(n=>n+10)}>Show more sessions</button>}
    </details>}
  </div>
}

type EditorProps = {
  group:ManagedGroup; project:string; sample:boolean; value:IssueState; busy:boolean
  change:(update:Partial<IssueState>)=>void; save:()=>void; reset:()=>void; play:(s:Affected)=>void
}
function Editor({group,project,sample,value,busy,change,save,reset,play}:EditorProps) {
  const dirty=!same(group.state,value)
  const conflict=dirty && value.revision!==group.state.revision
  const saved=group.state.updatedAt
  return <section className="panel issue-editor" aria-label="Issue details">
    <div className="editor-top">
      <div className="issue-context"><span>{group.kind}</span> · {project}</div>
      <h2>{group.title}</h2>
      <div className="issue-meta">{group.detail}</div>
      <div className="issue-stats"><span><strong>{group.events}</strong> {group.events===1?'event':'events'}</span>
        <span><strong>{group.sessions.length}</strong> {group.sessions.length===1?'session':'sessions'}</span>
        <button className="subtle" onClick={()=>play(group.sessions[0])}><Play size={14} fill="currentColor"/>{sample?'Replay example':'Watch replay'}</button>
      </div>
    </div>
    <form onSubmit={e=>{e.preventDefault();if(dirty && !busy && !conflict)save()}}>
      {hasReturned(group) && <p className="returned"><TriangleAlert size={16}/>Seen again since resolution. Set status to Open to investigate.</p>}
      <div className="issue-fields">
        <label>Status<div className="field-select"><Status value={value.status}/>
          <select disabled={busy} aria-label="Issue status" value={value.status} onChange={e=>change({status:e.target.value as IssueState['status']})}>
            {statuses.map(s=><option key={s}>{s}</option>)}
          </select><ChevronDown size={15}/></div>
        </label>
        <label>Priority<div className="field-select"><Priority value={value.priority}/>
          <select disabled={busy} aria-label="Issue priority" value={value.priority} onChange={e=>change({priority:e.target.value as IssueState['priority']})}>
            {priorities.map(p=><option key={p}>{p}</option>)}
          </select><ChevronDown size={15}/></div>
        </label>
      </div>
      <label className="note-label" htmlFor="debug-note"><NotebookPen size={15}/>Debugging notes<span>{value.notes.length} / {noteLimit}</span></label>
      <textarea id="debug-note" aria-label="Debugging notes" maxLength={noteLimit} placeholder="What triggered the error? What did you try?" disabled={busy}
        value={value.notes} onChange={e=>change({notes:e.target.value})}/>
      {conflict && <div className="issue-conflict" role="alert">
        <b>Updated in another tab</b>
        <p>Latest save · {group.state.status} · {group.state.priority}</p>
        <p>{group.state.notes || 'No notes'}</p>
        <button type="button" className="subtle" onClick={reset}>Use latest</button>
        <button type="button" className="subtle" onClick={()=>change({revision:group.state.revision})}>Keep my draft</button>
      </div>}
      <div className="editor-actions">
        <span>{dirty?'Unsaved changes':saved?'Saved '+date.format(saved):sample?'Example only':'Stored locally'}</span>
        {dirty && !conflict && <button className="discard" type="button" disabled={busy} onClick={reset}>Discard</button>}
        <button className="primary" disabled={busy || !dirty || conflict} type="submit"><Save size={15}/>{busy?'Saving…':'Save changes'}</button>
      </div>
    </form>
    <Occurrences group={group} sample={sample} play={play}/>
  </section>
}

export function IssuesPage({projects,sample,focusId,eventIndex}:{
  projects:Project[];sample:boolean;focusId?:string;eventIndex:number
}) {
  const [groups,setGroups]=useState<ManagedGroup[]>()
  const [choice,setChoice]=useState('')
  const [status,setStatus]=useState('')
  const [project,setProject]=useState('')
  const [priority,setPriority]=useState('')
  const [sort,setSort]=useState('priority')
  const [search,setSearch]=useState('')
  const [drafts,setDrafts]=useState<Record<string,IssueState>>({})
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [refresh,setRefresh]=useState(0)
  const [playing,setPlaying]=useState<Affected>()
  const editor=useRef<HTMLDivElement>(null)
  const names=new Map(projects.map(p=>[p.id,p.name]))
  const nameOf=(group:ManagedGroup)=>sample?'Checkout example':names.get(group.projectId) ?? 'Project'

  useEffect(()=>{
    if (sample) {setGroups(exampleGroups()); return}
    let valid=true
    setError('')
    setBusy(true)
    void request<ManagedGroup[]>('issues').then(data=>{
      if (valid) setGroups(data)
    },err=>{if(valid)setError(message(err))}).finally(()=>{if(valid)setBusy(false)})
    return ()=>{valid=false}
  },[sample,refresh])
  useEffect(()=>{
    if (!notice) return
    const timer=setTimeout(()=>setNotice(''),3000)
    return ()=>clearTimeout(timer)
  },[notice])
  useEffect(()=>{
    if (sample || !Object.keys(drafts).length) return
    const warn=(event:BeforeUnloadEvent)=>{ event.preventDefault();event.returnValue=true }
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[drafts,sample])

  const scoped=(groups ?? []).filter(g=>(!project || project===g.projectId) &&
    (!priority || priority===g.state.priority) && [nameOf(g),g.kind,g.title,g.detail,g.state.notes].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const visible=scoped.filter(g=>!status || status===g.state.status)
  visible.sort((a,b)=>(sort==='priority' ? rank(a.state.priority)-rank(b.state.priority) :
    sort==='events' ? b.events-a.events : 0) || b.last-a.last)
  const target=visible.find(g=>g.sessions.some(s=>s.event===eventIndex && (sample || s.id===focusId)))
  const group=visible.find(g=>g.key===choice) ?? target ?? visible[0]
  const value=group && (drafts[group.key] ?? group.state)
  function update(key:string,next?:IssueState) {
    setDrafts(old=>{
      const copy={...old}
      if (next) copy[key]=next
      else delete copy[key]
      return copy
    })
  }
  function change(patch:Partial<IssueState>) {
    const next={...value,...patch}
    update(group.key,same(group.state,next)?undefined:next)
    setNotice('')
  }
  function clear() {setProject('');setSearch('');setStatus('');setPriority('')}
  async function save() {
    if (busy) return
    setBusy(true)
    setError('')
    const {id,event}=group.sessions[0]
    const {status,priority,notes,revision}=value
    try {
      const state=sample ? {...value,updatedAt:Date.now(),revision:revision+1} :
        await request<IssueState>('issues',{sessionId:id,event,status,priority,notes,revision},'PATCH')
      setGroups(previous=>previous?.map(g=>g.key===group.key?{...g,state}:g))
      setChoice(group.key)
      update(group.key)
      setNotice(sample?'Example updated for this visit':'Issue saved')
    } catch(err) {
      if (err instanceof RequestFailure && err.status===409) setRefresh(n=>n+1)
      else setError(message(err))
    } finally {setBusy(false)}
  }
  const close=()=>setPlaying(undefined)
  return <div className="issues-board">
    <div className="title-line">
      <div><h1>Issues</h1>
        <p>{sample?'Example data · Changes reset when you leave.':'All saved sessions · Grouped by project.'} <a href={sample?'#/issues':'#/issues/example'}>{sample?'View my issues':'Try example'}</a></p>
      </div>
      <div className="issue-actions">
        {!sample && <><label className="sort"><select aria-label="Issue project" value={project} onChange={e=>setProject(e.target.value)}>
          <option value="">All projects</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}{p.archived?' (archived)':''}</option>)}
        </select><ChevronDown size={15}/></label>
        <button disabled={busy} className="square" aria-label="Refresh issues" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16}/></button></>}
      </div>
    </div>
    {error && <div className="error" role="alert">{error}</div>}
    {!groups ? !error && <div className="quiet">Loading issues…</div> : !groups.length ?
      <div className="panel empty"><ListChecks size={32}/><h3>No saved issues yet</h3>
        <p>Try “Simulate failure” in the demo cart, then stop and save the recording.</p>
        <a className="subtle" href="#/recorder">Open recorder</a></div> : <>
      <div className="issue-tabs">
        {['',...statuses].map(s=><button key={s} aria-pressed={status===s} onClick={()=>setStatus(s)}>
          {s || 'All'}<span>{s?scoped.filter(g=>g.state.status===s).length:scoped.length}</span>
        </button>)}
      </div>
      <div className="issue-layout">
        <div className="panel issue-list">
          <div className="issue-tools">
            <label className="entry"><Search size={16}/><input type="search" aria-label="Search issues" placeholder="Search issues or notes" value={search} onChange={e=>setSearch(e.target.value)}/></label>
            <label className="sort"><select aria-label="Filter priority" value={priority} onChange={e=>setPriority(e.target.value)}>
              <option value="">All priorities</option>{priorities.map(p=><option key={p}>{p}</option>)}</select><ChevronDown size={14}/></label>
            <label className="sort"><ArrowUpDown size={13}/><select aria-label="Sort issues" value={sort} onChange={e=>setSort(e.target.value)}>
              <option value="priority">Priority</option><option value="recent">Last seen</option><option value="events">Frequency</option>
            </select><ChevronDown size={14}/></label>
          </div>
          <div className="issue-items">
            {visible.map(g=><button className="issue-item" aria-current={group?.key===g.key} key={g.key} onClick={()=>{
              setChoice(g.key)
              if (window.matchMedia('(max-width: 840px)').matches) editor.current?.scrollIntoView({block:'start'})
            }}>
              <span className="issue-flags"><Status value={g.state.status}/><Priority value={g.state.priority}/></span>
              <strong>{g.title}</strong>
              <span className="issue-source">{nameOf(g)} · {g.kind}</span>
              <span className="issue-foot">{g.events} {g.events===1?'event':'events'} · {g.sessions.length} {g.sessions.length===1?'session':'sessions'}
                {drafts[g.key]?<em>Unsaved</em>:hasReturned(g)?<em>Seen again</em>:<time>{date.format(g.last)}</time>}
              </span>
            </button>)}
            {!visible.length && <div className="group-empty">No matching issues<button className="subtle" onClick={clear}>Clear filters</button></div>}
          </div>
        </div>
        <div ref={editor} className="editor-slot">
          {group && <Editor key={group.key} group={group} project={nameOf(group)} sample={sample} value={value}
            busy={busy} change={change} save={save} reset={()=>update(group.key)} play={setPlaying}/>}
        </div>
      </div>
    </>}
    {notice && <div className="notice" role="status"><Check size={15}/>{notice}</div>}
    {playing && <Details id={sample?'example':playing.id} projects={projects} eventIndex={playing.event} watching fromIssues back={close} close={close} removed={close}/>}
  </div>
}
