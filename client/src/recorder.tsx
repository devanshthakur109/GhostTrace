import { useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowDownUp, Check, ChevronDown, CircleDot, CodeXml, Download, Folder, Globe, TriangleAlert, Terminal, Unplug,
  Image, Keyboard, MousePointer2, MousePointerClick, Navigation, Plus, RotateCcw, Save, ShieldCheck, Square, Store,
} from 'lucide-react'
import type { Project } from '../../shared/workspace.ts'
import { fetchPolicy } from './privacy-api.ts'
import type { Privacy } from '../../shared/privacy.ts'
import { Recording, categories, clock, type Category, type Row } from './recording.ts'
import './recorder.css'

const symbols = {
  Performance:Activity,
  JavaScript: TriangleAlert, Promise: TriangleAlert, Console: Terminal, Network: Unplug,
  Snapshot: Image, Navigation, Click: MousePointerClick, Pointer: MousePointer2, Scroll: ArrowDownUp,
  'DOM change': CodeXml, Input: Keyboard, Other: Activity,
}
const tones = {
  Performance:'Teal',
  JavaScript:'Rose', Promise:'Rose', Console:'Orange', Network:'Rose',
  Snapshot: 'Blue', Navigation: 'Teal', Click: 'Lime', Pointer: 'Blue', Scroll: 'Orange',
  'DOM change': 'Violet', Input: 'Rose', Other: 'Neutral',
}

function EventRow({ row }: { row: Row }) {
  const Icon = symbols[row.kind]
  return <li className={'capture-event c-' + tones[row.kind]}>
    <span className="project-icon"><Icon size={16}/></span>
    <span className="row-text"><strong>{row.kind}</strong><span title={row.detail}>{row.detail}</span></span>
    <time>{clock(row.elapsed)}.{String(row.elapsed % 1000).padStart(3, '0')}</time>
  </li>
}

export function RecorderPage({ projects, create, initial }: { projects: Project[]; create: () => void; initial?:string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const current = useRef<Recording | null>(null)
  const [selected, setSelected] = useState(initial ?? projects[0]?.id)
  const project = projects.find(p => p.id === selected) ?? projects[0]
  const [state, setState] = useState<'Ready' | 'Recording' | 'Stopped'>('Ready')
  const [filter, setFilter] = useState<Category | ''>('')
  const [ready, setReady] = useState(false)
  const [checking,setChecking] = useState(false)
  const [policy,setPolicy] = useState<Privacy>()
  const starting = useRef(0)
  const [key, setKey] = useState(0)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState('')
  const [saved, setSaved] = useState(false)
  const [, update] = useState(0)
  const live = state === 'Recording'
  const stopped = state === 'Stopped'

  function stop(reason = '') {
    current.current?.stop()
    setReason(reason)
    setState('Stopped')
  }

  useEffect(() => () => { starting.current++; current.current?.stop(); current.current = null }, [])
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => update(t => t + 1), 200)
    const end = () => stop('Page closed.')
    window.addEventListener('pagehide', end)
    return () => { clearInterval(timer); window.removeEventListener('pagehide', end) }
  }, [live])
  useEffect(() => {
    starting.current++
    setChecking(false)
    if (current.current && current.current.projectId !== project?.id) {
      current.current.stop()
      current.current = null
      setState('Ready')
      setFilter('')
      setReason('')
      setError('The selected project is no longer active.')
      setSaved(false)
      setSaving('')
    }
  }, [project?.id])

  async function start() {
    if (!project || current.current || checking) return
    const token=++starting.current
    setChecking(true)
    setError('')
    let settings:Privacy
    try {
      settings=await fetchPolicy(project.id)
    } catch {
      if (token===starting.current) setError('Could not verify privacy settings. Recording did not start. Try again.')
      return
    } finally { if (token===starting.current) setChecking(false) }
    const api = frame.current?.contentWindow?.ghostTraceDemo
    if (token!==starting.current || !api || current.current) return
    setPolicy(settings)
    const capture = new Recording(project.id)
    current.current = capture
    try {
      capture.start(api, settings.exclude, () => {
        if (current.current === capture) stop('Recording limit reached.')
      })
      setState('Recording')
    } catch {
      capture.stop()
      current.current = null
      setError('Could not record the demo. Reload the store and try again.')
    }
  }

  function reset() {
    setSaved(false)
    current.current?.stop()
    current.current = null
    setFilter('')
    setState('Ready')
    setReason('')
    setError('')
    setReady(false)
    setKey(k => k + 1)
  }

  async function save() {
    const capture = current.current
    if (!capture || saving || saved) return
    setError('')
    try {
      await window.saveGhostTraceSession(capture.file(), (n,total) => {
        if (current.current === capture) setSaving(`Saving ${n + 1}/${total}…`)
      })
      if (current.current === capture) setSaved(true)
    } catch (err) {
      if (current.current === capture) setError(err instanceof Error ? err.message : 'Cannot save this session.')
    } finally { setSaving('') }
  }

  if (!project) return <>
    <h1>Session recorder</h1>
    <div className="panel empty no-project">
      <Folder size={30}/><h3>Choose a home for your recording</h3>
      <p>Create an active project to try the local demo.</p>
      <button className="primary" onClick={create}><Plus size={17}/>New project</button>
      <a href="#/archived">Browse archived projects</a>
    </div>
  </>

  const info = current.current?.summary(filter || undefined)
  return <div className="recorder">
    <div className="title-line">
      <div><h1>Session recorder</h1><p>Capture interactions inside the demo store only.</p></div>
      <div className="record-actions">
        <label className="sort choose-project"><Folder size={16}/>
          <select aria-label="Recording project" value={project.id} disabled={checking || state !== 'Ready'} onChange={e => setSelected(e.target.value)}>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select><ChevronDown size={15}/>
        </label>
        {stopped ? <>
          <button className="subtle" onClick={reset} disabled={!!saving}><RotateCcw size={15}/>Clear</button>
          <button className="subtle" onClick={() => current.current?.download()}><Download size={16}/>Export JSON</button>
          {saved ? <a className="primary" href="#/sessions"><Check size={16}/>View sessions</a> :
            <button className="primary" disabled={!!saving} onClick={save}><Save size={16}/>{saving || 'Save session'}</button>}
        </> : live ?
          <button className="primary stop" onClick={() => stop()}><Square size={13} fill="currentColor"/>Stop recording</button> :
          <button className="primary" disabled={!ready || checking} onClick={start}><CircleDot size={17}/>{checking?'Checking privacy…':'Start recording'}</button>}
      </div>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="studio">
      <div className="panel demo-panel">
        <div className="panel-head">
          <h2><Store size={18}/>Demo store</h2>
          <button className="square" disabled={live || checking} aria-label="Reload store" title="Reload store" onClick={() => {
            setReady(false); setKey(k => k + 1); setError('')
          }}><RotateCcw size={16}/></button>
        </div>
        <iframe title="Demo store" src="/demo.html" key={key} ref={frame} referrerPolicy="no-referrer" onLoad={() => {
          const loaded = !!frame.current?.contentWindow?.ghostTraceDemo
          setReady(loaded)
          if (live) stop('The demo reloaded.')
          if (!loaded) setError('The store did not load. Try reloading the store.')
        }}/>
        <div className="record-note"><ShieldCheck size={16}/>Inputs masked <span>·</span>
          {state==='Ready' ? <a href={'#/privacy/'+project.id}>Project privacy settings</a> :
          policy?.exclude.length ? 'Excluded '+policy.exclude.join(', ') : 'Try “Simulate failure” or “Simulate slow API” in the cart'}</div>
      </div>
      <div className="panel stream">
        <div className="panel-head">
          <h2><Activity size={18}/>Event stream</h2>
          <span className={'pill stage ' + state} role="status">{stopped ? <Check size={14}/> : <i/>}{state}</span>
        </div>
        <div className="readings">
          <div><span>Duration</span><strong>{clock(info?.elapsed ?? 0)}</strong></div>
          <div><span>Events</span><strong data-testid="events">{info?.count ?? 0}</strong></div>
          <div><span>Size</span><strong>{((info?.size ?? 0) / 1024).toFixed(1)} <small>KB</small></strong></div>
        </div>
        {!info ? <div className="waiting">
          <div className="pulse-art"><MousePointerClick size={30}/></div>
          <h3>Waiting for events</h3>
          <p>Start recording, try a color, scroll down or add the keyboard to your cart.</p>
        </div> : <>
          <div className="stream-tools">
            <label className="sort"><select value={filter} aria-label="Filter events" onChange={e => setFilter(e.target.value as Category | '')}>
              <option value="">All events</option>
              {categories.map(kind => <option key={kind}>{kind}</option>)}
            </select><ChevronDown size={14}/></label>
            <span>Latest 100</span>
          </div>
          {info.rows.length ? <ol aria-label="Recorded events">{info.rows.map(row => <EventRow row={row} key={row.index}/>)}</ol> :
            <div className="waiting"><Globe size={22}/><p>No matching events.</p></div>}
        </>}
        <div className="record-note">
          {stopped ? saved ? 'Saved to your local project.' : reason + ' Save or export before leaving.' :
            live ? 'In memory · Stop to save or export' : 'Up to 3 min · 5 MiB · 5,000 events'}
        </div>
      </div>
    </div>
  </div>
}
