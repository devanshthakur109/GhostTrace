import { useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowRight, Check, ChevronDown, Clock3, Database, Folder, Keyboard, LockKeyhole,
  MousePointer2, Plus, RotateCcw, Save, ShieldCheck, Trash2,
} from 'lucide-react'
import { exclusions, type Exclusion } from '../../sdk/src/privacy.ts'
import { periods, type Privacy, type SavedPolicy } from '../../shared/privacy.ts'
import type { Project } from '../../shared/workspace.ts'
import { message, request } from './api.ts'
import { usePolicy } from './privacy-api.ts'
import './privacy.css'

const controls = {
  forms: {icon:Keyboard, title:'Hide form fields', help:'Replace inputs, text areas and dropdowns with private blocks. Skip input changes.'},
  pointer: {icon:MousePointer2, title:'Hide pointer activity', help:'Skip clicks, cursor paths, touches and drags. Scrolling stays visible.'},
  diagnostics: {icon:Activity, title:'Skip diagnostics', help:'Omit errors, console reports, API requests and performance timings.'},
}
const sessions=(count:number)=>count+' session'+(count===1?'':'s')
const bytes=(n:number)=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB'

function Editor({policy,project,refresh,saved}:{
  policy:Privacy; project:Project; refresh:()=>void; saved:(result:SavedPolicy)=>void
}) {
  const [days,setDays]=useState(policy.days)
  const [exclude,setExclude]=useState(policy.exclude)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const confirm=useRef<HTMLDialogElement>(null)
  const count=policy.expired[days]
  const keep=policy.total-count
  const changed=days!==policy.days || exclusions.some(item=>policy.exclude.includes(item)!==exclude.includes(item))
  const review=days!==policy.days && days!==0

  function toggle(item:Exclusion) {
    setExclude(current=>exclusions.filter(k=>k===item?!current.includes(k):current.includes(k)))
  }
  async function save() {
    if (busy || !changed) return
    confirm.current?.close()
    setBusy(true)
    setError('')
    try {
      const result=await request<SavedPolicy>('privacy/'+project.id,{
        days,exclude,revision:policy.revision,confirmedCount:review?count:undefined,
      },'PATCH')
      saved(result)
    } catch(err) {setError(message(err))}
    finally {setBusy(false)}
  }
  return <>
    <div className="privacy-banner">
      <span className="project-icon c-Lime"><ShieldCheck size={23}/></span>
      <div><h2>Always protected</h2>
        <p>Typed values are masked. Passwords and private sections are blocked. Recording requires consent.</p>
      </div>
      <div className="masked-sample" aria-label="Masked value example"><LockKeyhole size={15}/>••••••••</div>
    </div>
    <div className="privacy-grid">
      <div className="panel">
        <div className="panel-head"><h2>Recording exclusions</h2>
          <button className="more-private" disabled={busy || exclude.length===exclusions.length}
            onClick={()=>setExclude([...exclusions])}>{exclude.length===exclusions.length?'All excluded':'Exclude all'}</button>
        </div>
        {exclusions.map(key=>{
          const {icon:Icon,title,help}=controls[key]
          return <button className="exclude-row" key={key} role="switch" aria-label={title} aria-checked={exclude.includes(key)}
            disabled={busy} aria-describedby={'help-'+key} onClick={()=>toggle(key)}>
            <Icon size={19}/><span><strong>{title}</strong><span id={'help-'+key}>{help}</span></span><i/>
          </button>
        })}
      </div>
      <div className="panel">
        <div className="panel-head"><h2>Session retention</h2>
          <span className="retention-state"><Clock3 size={14}/>{policy.days?'After '+policy.days+' days':'Auto-delete off'}</span>
        </div>
        <div className="retention-options">
          <h3>Keep saved sessions for</h3>
          <div className="periods" role="group" aria-label="Retention period">
            {periods.map(n=><button key={n} disabled={busy} aria-pressed={days===n} onClick={()=>setDays(n)}>{n?n+' days':'Forever'}</button>)}
          </div>
          <div className="retention-preview">
            <div><span><Database size={15}/>{sessions(policy.total)} saved</span><span>{bytes(policy.bytes)}</span></div>
            <div className="retention-track"><i style={{width:(policy.total?100*keep/policy.total:0)+'%'}}/><i style={{width:(policy.total?100*count/policy.total:0)+'%'}}/></div>
            <div><span><i/>{keep} to keep</span><span><i/>{count} to delete</span></div>
          </div>
          <p>{days===0?'Sessions stay on this device until you delete them.':
            'Age starts on save. GhostTrace checks at startup and hourly while running.'} Exported files and issue notes stay separate.</p>
        </div>
      </div>
    </div>
    <div className="privacy-footer">
      <p>Exclusions apply to new recordings. Update your website’s SDK snippet after each change.</p>
      <div>
        {changed && <button className="subtle" disabled={busy} onClick={()=>{setDays(policy.days);setExclude(policy.exclude);setError('')}}>Reset</button>}
        <button className="primary" disabled={busy || !changed} onClick={()=>review?confirm.current?.showModal():void save()}>
          <Save size={15}/>{busy?'Saving…':'Save changes'}</button>
      </div>
    </div>
    {error && <p role="alert" className="error">{error} <button className="subtle" onClick={refresh}>Reload settings</button></p>}
    {!project.archived && <div className="privacy-links">
      <a href={'#/recorder/'+project.id}>Open recorder <ArrowRight size={14}/></a>
      <a href={'#/sdk/'+project.id}>View SDK snippet <ArrowRight size={14}/></a>
    </div>}
    <dialog className="project-dialog retention-dialog" aria-labelledby="retention-heading" ref={confirm}>
      <h2 id="retention-heading">Enable automatic deletion?</h2>
      <p>Keep sessions in <strong>{project.name}</strong> for {days} days from the time they were saved.</p>
      <p>{count ? sessions(count)+' will be permanently deleted now.' : 'No sessions will be deleted now.'} Future expired sessions will be removed automatically, even if this project is archived. This cannot be undone.</p>
      <div className="dialog-actions">
        <button className="subtle" onClick={()=>confirm.current?.close()}>Cancel</button>
        <button className="primary" onClick={()=>void save()}><Trash2 size={15}/>{count?'Delete '+sessions(count)+' and enable':'Enable auto-delete'}</button>
      </div>
    </dialog>
  </>
}

function Settings({project}:{project:Project}) {
  const {policy,setPolicy,error,reload}=usePolicy(project.id)
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    if (!notice) return
    const timer=setTimeout(()=>setNotice(''),3500)
    return ()=>clearTimeout(timer)
  },[notice])
  if (!policy) return <div className="panel quiet">{error?<><p role="alert">{error}</p>
    <button className="subtle" onClick={reload}>Retry</button></>:'Loading settings…'}</div>
  return <div onClick={()=>setNotice('')}>
    <Editor project={project} policy={policy} key={policy.revision} refresh={reload} saved={({policy,deleted})=>{
      setPolicy(policy)
      setNotice('Privacy settings saved.'+(deleted?' Deleted '+sessions(deleted)+'.':''))
    }}/>
    {notice && <div className="notice" role="status"><Check size={17}/>{notice}</div>}
  </div>
}

export function PrivacyPage({projects,id,create}:{projects:Project[];id?:string;create:()=>void}) {
  const project=id?projects.find(p=>p.id===id):projects.find(p=>!p.archived)??projects[0]
  const [version,refresh]=useState(0)
  return <div className="privacy-page">
    <div className="title-line">
      <div><h1>Privacy</h1><p>Choose what to record and how long to keep it.</p></div>
      {!!projects.length && <div className="record-actions">
        <label className="sort choose-project"><Folder size={16}/>
          <select aria-label="Privacy project" value={project?.id??''} onChange={e=>{location.hash='/privacy/'+e.target.value}}>
            {!project && <option value="" disabled>Select project</option>}
            {projects.map(p=><option value={p.id} key={p.id}>{p.name}{p.archived?' (archived)':''}</option>)}
          </select><ChevronDown size={15}/>
        </label>
        <button className="square" aria-label="Refresh saved settings" title="Reload settings and discard edits" onClick={()=>refresh(v=>v+1)}><RotateCcw size={16}/></button>
      </div>}
    </div>
    {project?<Settings key={project.id+'-'+version} project={project}/>:
      <div className="panel empty no-project"><ShieldCheck size={30}/><h3>{projects.length?'Choose an available project':'Create a project to set privacy controls'}</h3>
      <p>Input masking is always on. Automatic deletion is off by default.</p>
      <button className="primary" onClick={create}><Plus size={16}/>New project</button></div>}
  </div>
}
