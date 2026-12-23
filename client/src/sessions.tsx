import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  Activity, ArrowDownUp, Check, ChevronDown, ChevronLeft, ChevronRight, CircleDot, Clock3, CodeXml, TriangleAlert,
  Database, Download, Folder, HardDrive, Layers, MousePointerClick, Play, Plus, RefreshCw, Store, Trash2, Upload, X,
} from 'lucide-react'
import type { Project } from '../../shared/workspace.ts'
import type { SessionInfo, SessionPage, SessionFile } from '../../shared/sessions.ts'
import { request, message } from './api.ts'
import { clock } from './recording.ts'
import { Replay } from './replay.tsx'
import example from './demo/failure.json?raw'
import './sessions.css'

const browserDemo = import.meta.env.MODE === 'portfolio'

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const duration = (ms: number) => ms < 1000 ? ms + ' ms' : clock(ms)
const size = (bytes: number) => bytes >= 1048576 ? (bytes / 1048576).toFixed(2) + ' MiB' :
  bytes >= 1024 ? (bytes / 1024).toFixed(1) + ' KiB' : bytes + ' B'
const sourceName = (session: SessionInfo) => session.format === 'ghosttrace-demo-v1' ? 'Demo' : 'SDK'

function download(file: SessionFile) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'ghosttrace-' + file.sessionId + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function EventChart({ file }: { file: SessionFile }) {
  const histogram = Array<number>(48).fill(0)
  let clicks = 0, scrolls = 0, changes = 0
  for (const event of file.events) {
    const fraction = (event.timestamp - file.startedAt) / Math.max(1, file.durationMs)
    histogram[Math.max(0, Math.min(47, Math.floor(fraction * 48)))]++
    if (event.type !== 3) continue
    if (event.data.source === 2 && event.data.type === 2) clicks++
    if (event.data.source === 3) scrolls++
    if (event.data.source === 0) changes++
  }
  const peak = Math.max(1, ...histogram)
  return <div className="distribution">
    <div className="chart-head"><strong>Event activity</strong><span>{file.events.length.toLocaleString()} events</span></div>
    <div className="histogram" role="img" aria-label={`Event counts in 48 equal intervals. Peak ${peak} events.`}>
      {histogram.map((n,i) => <div key={i} title={n + ' events'} style={{ height: n ? Math.max(7, 100 * n / peak) + '%' : '2px', opacity: n ? 1 : .17 }}/>)}
    </div>
    <div className="chart-head"><span>00:00</span><span>{duration(file.durationMs)}</span></div>
    <div className="breakdown">
      <span><MousePointerClick size={15}/>{clicks} clicks</span>
      <span><ArrowDownUp size={15}/>{scrolls} scrolls</span>
      <span><CodeXml size={15}/>{changes} DOM changes</span>
    </div>
  </div>
}

type RecordingDetail = {file:SessionFile; meta:SessionInfo}
export function Details({ id, projects, watching, back, close, removed, eventIndex, fromIssues, fromPerformance, sampleFile }: {
  fromPerformance?:boolean
  sampleFile?:SessionFile
  fromIssues?:boolean
  eventIndex?:number
  id:string; projects:Project[]; watching:boolean; back:()=>void; close:()=>void; removed:()=>void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [detail, setDetail] = useState<RecordingDetail>()
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const path = 'sessions/' + id
  useEffect(() => {
    dialog.current?.showModal()
    if (id === 'example') return
    void request<RecordingDetail>(path+'?details=1').then(setDetail, err => setError(message(err)))
  }, [path])

  async function remove() {
    setBusy(true)
    try {
      await request(path, {}, 'DELETE')
      removed()
    } catch (err) { setError(message(err)) }
    finally { setBusy(false) }
  }

  if (id === 'example') return <dialog ref={dialog} className="player-dialog" aria-labelledby="session-heading" onCancel={close}>
    <Replay file={sampleFile ?? exampleFile} project="Checkout example" back={close} close={close} eventIndex={eventIndex} fromIssues={fromIssues} fromPerformance={fromPerformance}/>
  </dialog>
  if (!detail) return <dialog ref={dialog} className="session-detail" aria-label="Session details" onCancel={close}>
    <div className="dialog-header">
      {error ? <p role="alert" className="error">{error}</p> : <p>Reading events…</p>}
      <button aria-label="Close session" onClick={close}><X size={19}/></button>
    </div>
  </dialog>
  const {file,meta:row} = detail
  const project = projects.find(p => p.id === row.projectId)?.name ?? 'Project'
  return <dialog ref={dialog} className={watching ? 'player-dialog' : 'session-detail'} aria-labelledby="session-heading" onCancel={e => {
    if (busy) e.preventDefault()
    else close()
  }}>
    {watching ? <Replay file={file} project={project} back={back} close={close} eventIndex={eventIndex} fromIssues={fromIssues} fromPerformance={fromPerformance}/> : <>
    <div className="dialog-header">
      <h2 id="session-heading">{confirm ? 'Delete this session?' : 'Session details'}</h2>
      <button aria-label="Close session" onClick={close} disabled={busy}><X size={19}/></button>
    </div>
    <div className="session-project"><Folder size={16}/>{project} · {sourceName(row)}</div>
    <div className="session-id">{row.sessionId}</div>
    {confirm ? <p>This permanently removes this recording and all its batches from local storage. Your project stays intact.</p> :
      <>
        <button className="primary watch" onClick={() => {location.hash = '/' + path + '/replay'}}><Play size={16} fill="currentColor"/>Watch replay</button>
        {row.issueCount > 0 && <div className="issue-notice"><TriangleAlert size={16}/>{row.issueCount} {row.issueCount === 1 ? 'issue' : 'issues'} · Select a red event in the replay to inspect it.</div>}
        <EventChart file={file}/>
        <dl>
          <dt>Recorded</dt><dd>{date.format(row.startedAt)}</dd>
          <dt>Saved</dt><dd>{date.format(new Date(row.savedAt))}</dd>
          <dt>Stored batches</dt><dd>{row.batchCount}</dd>
          <dt>Original size</dt><dd>{size(row.originalBytes)}</dd>
          <dt>{browserDemo ? 'JSON size' : 'Gzip size'}</dt><dd>{size(row.storedBytes)}</dd>
        </dl>
      </>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="dialog-actions">
      {confirm ? <>
        <button className="subtle" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        <button className="primary stop" disabled={busy} onClick={remove}>Delete permanently</button>
      </> : <>
        <button className="subtle remove-session" onClick={() => setConfirm(true)}><Trash2 size={16}/>Delete</button>
        <button className="primary" onClick={() => download(file)}><Download size={16}/>Export JSON</button>
      </>}
    </div>
    </>}
  </dialog>
}

// A fixed synthetic recording, independent of saved sessions and their ownership.
export const exampleFile:SessionFile = JSON.parse(example)

export function Sessions({ projects, replayId }: { projects: Project[]; replayId?:string }) {
  const [project, setProject] = useState('')
  const [format, setFormat] = useState('')
  const [issues, setIssues] = useState(false)
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<SessionPage>()
  const [selected, setSelected] = useState<string>()
  const sessionId = replayId ?? selected
  function leaveReplay(keepDetails: boolean) {
    setSelected(keepDetails ? sessionId : undefined)
    if (replayId) location.replace('#/sessions')
  }
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const refresh = () => setVersion(v => v + 1)
  const projectOf = (row: SessionInfo) => projects.find(p => p.id === row.projectId)
  useEffect(() => {
    let valid = true
    setResult(undefined)
    setError('')
    const params = new URLSearchParams({ project, format, page: String(page) })
    if (issues) params.set('issues','1')
    void request<SessionPage>('sessions?' + params).then(data => {
      if (!valid) return
      if (!data.rows.length && page > 1) setPage(1)
      else setResult(data)
    }, err => { if (valid) setError(message(err)) })
    return () => { valid = false }
  }, [project, format, page, version, issues])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(timer)
  }, [notice])

  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setBusy(true)
    setError('')
    try {
      if (file.size > 6 * 1024 * 1024) throw new Error('File too large. Choose a GhostTrace JSON file up to 6 MiB.')
      const recording: SessionFile = JSON.parse(await file.text())
      if (!projects.some(p => p.id === recording?.projectId && !p.archived)) {
        throw new Error('Use a GhostTrace export from an active project in this account.')
      }
      const receipt = await window.saveGhostTraceSession(recording)
      setProject('')
      setFormat('')
      setIssues(false)
      setPage(1)
      setNotice(receipt.duplicate ? 'Session already saved' : 'Session imported')
      refresh()
    } catch (err) {
      setError(err instanceof SyntaxError ? 'Invalid JSON. Choose an original GhostTrace export.' :
        err instanceof Error ? err.message : 'Import failed.')
    } finally { setBusy(false) }
  }

  const filtered = !!(project || format || issues)
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0
  const ratio = result?.original ? Math.round((1 - result.stored / result.original) * 100) : 0
  const savings = browserDemo ? 'JSON' : ratio > 0 ? ratio + '% smaller' : 'Gzip'
  return <div className="sessions">
    <div className="title-line">
      <div><h1>Sessions</h1><p>Saved on this device. <a className="example-replay" href="#/sessions/example/replay"><Play size={12} fill="currentColor"/>Example replay</a></p></div>
      <div className="record-actions">
        <input hidden aria-label="Recording file" ref={input} type="file" accept=".json,application/json" onChange={importFile}/>
        <button disabled={busy} className="subtle" onClick={() => input.current?.click()}>
          <Upload size={16}/>{busy ? 'Importing…' : 'Import JSON'}
        </button>
        <a className="primary" href="#/recorder"><Plus size={17}/>New recording</a>
      </div>
    </div>
    <div className="stats">
      {[
        {label:'Saved sessions', value: result?.total.toLocaleString(), icon: Layers, color: 'Lime'},
        {label:'Total events', value: result?.events.toLocaleString(), icon: Activity, color:'Blue'},
        {label:'Storage used', value: result && size(result.stored), icon: HardDrive, color:'Violet'},
      ].map(({label,value,icon: Icon,color}) => <div className={'panel stat c-' + color} key={color}>
        <span className="project-icon"><Icon size={20}/></span>
        <div><span>{label}</span><strong>{value ?? '—'}</strong></div>
        {label === 'Storage used' && !!result?.total && <small className={browserDemo ? 'storage-format' : undefined}>{savings}</small>}
      </div>)}
    </div>
    <div className="session-tools">
      <label className="sort"><Folder size={16}/><select aria-label="Filter by project" value={project} onChange={e => { setProject(e.target.value); setPage(1) }}>
        <option value="">All projects</option>
        {projects.map(p => <option key={p.id} value={p.id}>{p.name}{p.archived ? ' (archived)' : ''}</option>)}
      </select><ChevronDown size={15}/></label>
      <label className="sort"><select aria-label="Filter by source" value={format} onChange={e => { setFormat(e.target.value); setPage(1) }}>
        <option value="">All sources</option>
        <option value="ghosttrace-demo-v1">Demo</option>
        <option value="ghosttrace-sdk-v1">SDK</option>
      </select><ChevronDown size={15}/></label>
      <button className="subtle issues-only" aria-label="With issues" title="Show only sessions with issues" aria-pressed={issues}
        onClick={() => {setIssues(!issues); setPage(1)}}><TriangleAlert size={16}/><span>With issues</span></button>
      <button className="square" title="Refresh sessions" aria-label="Refresh sessions" onClick={refresh}><RefreshCw size={17}/></button>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="panel session-list">
      {result ? result.rows.length ? <>
        <div className="session-line labels"><span>Project / Session</span><span>Source</span><span>Recorded</span><span>Duration</span><span>Events</span><span>Size</span></div>
        {result.rows.map(row => {
          const info = projectOf(row)
          const demo = sourceName(row) === 'Demo'
          return <button key={row.sessionId} className="session-line" onClick={() => setSelected(row.sessionId)}>
            <span className="row-text"><strong>{info?.name ?? 'Project'}</strong><span>{row.sessionId.slice(0,8)}
              {row.issueCount > 0 && <b className="issue-count" aria-label={row.issueCount+' issues'}><TriangleAlert size={12}/>{row.issueCount}</b>}
            </span></span>
            <span className={'origin-tag ' + (demo ? 'demo' : 'sdk')}>{demo ? <Store size={13}/> : <CodeXml size={13}/>}{sourceName(row)}</span>
            <span className="recorded">{date.format(row.startedAt)}</span>
            <span className="elapsed"><Clock3 size={14}/>{duration(row.durationMs)}</span>
            <span>{row.eventCount.toLocaleString()}</span><span>{size(row.storedBytes)}</span><ChevronRight size={16}/>
          </button>
        })}
        <div className="session-pages"><span>Page {page} of {pages}</span>
          <button className="square" disabled={page === 1} aria-label="Previous page" onClick={() => setPage(page-1)}><ChevronLeft size={17}/></button>
          <button className="square" disabled={page >= pages} aria-label="Next page" onClick={() => setPage(page+1)}><ChevronRight size={17}/></button>
        </div>
      </> : filtered ? <div className="empty"><h3>No matching sessions</h3>
        <button className="subtle" onClick={() => {setFormat(''); setProject(''); setPage(1); setIssues(false)}}>Clear filters</button>
      </div> : <div className="empty first-session">
        <div className="pulse-art"><Database size={28}/></div>
        <h2>No saved sessions yet</h2><p>Stop a recording and choose <strong>Save session</strong>, or import a previous JSON export from this account.</p>
        <a className="subtle" href="#/recorder"><CircleDot size={16}/>Open recorder</a>
      </div> : !error && <div className="quiet">Loading sessions…</div>}
    </div>
    {sessionId && <Details key={sessionId} id={sessionId} projects={projects} watching={!!replayId}
      close={() => leaveReplay(false)} back={() => leaveReplay(true)}
      removed={() => {setSelected(undefined); refresh(); setNotice('Session deleted')}}/>}
    {notice && <div role="status" className="notice"><Check size={16}/>{notice}</div>}
  </div>
}
