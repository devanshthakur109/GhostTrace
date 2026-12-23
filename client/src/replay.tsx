import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowLeft, ChevronDown, Monitor, MousePointer2, MousePointerClick, MoveVertical, PanelTop, Gauge,
  Pause, Play, RotateCcw, RotateCw, ScanEye, ShieldCheck, TriangleAlert, X,
} from 'lucide-react'
import type { SessionFile } from '../../shared/sessions.ts'
import { clock } from './recording.ts'
import { bounded, currentIndex, cursorAt, timeline, type Timeline, type Cue } from './replay-timeline.ts'
import type { Issue } from '../../sdk/src/issues.ts'
import { createReplay } from './replay-dom.ts'
import './replay.css'

const icons = {Snapshot:Monitor, Click:MousePointerClick, Scroll:MoveVertical, Input:ShieldCheck, Page:PanelTop, Issue:TriangleAlert, Timing:Gauge}
const shell = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'"></head><body></body></html>`
const timestamp = (ms: number) => clock(ms) + '.' + Math.floor(ms % 1000 / 100)

function Screen({track, time, fail}: {track:Timeline; time:number; fail:()=>void}) {
  const stage = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const draw = useRef<ReturnType<typeof createReplay> | null>(null)
  const point = cursorAt(track.points,time)
  const click = track.clicks[currentIndex(track.clicks,time)]
  const age = click ? (time-click.at)/520 : 1

  function fit() {
    const el = frame.current, parent = stage.current
    if (!el || !parent || !viewport.current) return
    const w = Number(el.width), h = Number(el.height)
    const scale = Math.min((parent.clientWidth-24)/w,(parent.clientHeight-24)/h,1.5)
    viewport.current.style.transform = 'scale(' + scale + ')'
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(fit)
    observer.observe(stage.current!)
    observer.observe(frame.current!)
    return () => observer.disconnect()
  },[])
  function seek(ms: number) {
    try { draw.current?.(ms) }
    catch { fail() }
  }
  useLayoutEffect(() => { seek(time) },[time])
  function load() {
    draw.current = createReplay(frame.current!,track)
    seek(time)
    fit()
  }
  return <div ref={stage} className="replay-stage">
    <div ref={viewport} className="replay-viewport">
      <iframe ref={frame} sandbox="allow-same-origin" srcDoc={shell} title="Recorded page" tabIndex={-1}
        width="1024" height="720" onLoad={load}/>
      {age < 1 && <span className="replay-ripple" style={{left:click.x,top:click.y,transform:'scale(' + (.25 + age) + ')',opacity:1-age}}/>}
      {point && <MousePointer2 className="replay-pointer" size={26} fill="#222530" color="#fff"
        style={{left:point.x,top:point.y}}/>}
    </div>
  </div>
}

function Diagnostic({issue}: {issue:Issue}) {
  if (issue.kind === 'Network') return <span className="issue-detail">
    <strong>{issue.method} {issue.endpoint}</strong>
    {issue.transport} · {issue.status ? 'HTTP '+issue.status : 'No response'} · {issue.duration} ms
  </span>
  return <span className="issue-detail">
    <strong>{issue.message ?? 'Message masked'}</strong>
    {issue.frames.map((location,i) => <code key={i}>{location}</code>)}
  </span>
}

const Moments = memo(function Moments({track,active,select}: {track:Timeline;active:Cue;select:(cue:Cue)=>void}) {
  const [only,setOnly] = useState(false)
  const shown = only ? track.issues : track.cues
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const parent = list.current
    const item = parent?.children[shown.indexOf(active)] as HTMLElement | undefined
    if (!parent || !item) return
    const reveal = () => {
      const top = item.offsetTop
      if (top < parent.scrollTop || top+item.offsetHeight > parent.scrollTop+parent.clientHeight) {
        parent.scrollTop = top - Math.max(0,(parent.clientHeight-item.offsetHeight)/3)
      }
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [active,shown])
  return <div className="replay-moments">
    <div className="moments-title">Timeline {track.issues.length ?
      <button aria-pressed={only} onClick={() => setOnly(!only)} title="Filter timeline by issues">
        <TriangleAlert size={13}/>{track.issues.length} {track.issues.length === 1 ? 'issue' : 'issues'}
      </button> : <span>{track.cues.length}</span>}</div>
    <div ref={list} className="moments-list">
      {shown.map((cue,index) => {
        const {at,kind,label,issue,timing} = cue
        const Icon = icons[kind]
        const title = !issue ? label : issue.kind === 'Network' ? issue.method+' · '+(issue.status || 'Network error') :
          issue.kind === 'Console' ? 'console.error' : issue.kind+' · '+issue.name
        return <button key={index} aria-current={active === cue} onClick={() => select(cue)} className={issue ? 'issue-event' : timing ? 'timing-event' : ''} title={label}>
          <Icon size={15}/><span>{title}</span><time>{timestamp(at)}</time>
          {issue && active === cue && <Diagnostic issue={issue}/>}
          {timing && active===cue && <span className="issue-detail timing-detail">
            {timing.kind==='Page' ? <>
              <strong>Page load {timing.load} ms</strong>
              First byte {timing.ttfb} ms · DOM ready {timing.dom} ms
              {timing.fcp!==null && <span>First contentful paint {timing.fcp} ms</span>}
            </> : <>
              <strong>{timing.method} {timing.endpoint}</strong>
              {timing.transport} · HTTP {timing.status} · {timing.duration} ms
            </>}
          </span>}
        </button>
      })}
    </div>
  </div>
})

export function Replay({file,project,back,close,eventIndex,fromIssues,fromPerformance}: {
  fromPerformance?:boolean
  fromIssues?:boolean
  file: SessionFile; project: string; back:()=>void; close:()=>void; eventIndex?:number
}) {
  const track = useMemo(() => timeline(file),[file])
  const initial = useMemo(() => eventIndex===undefined ? undefined : track.cues.find(cue => cue.eventIndex === eventIndex),[track,eventIndex])
  const [time,setTime] = useState(initial?.at ?? 0)
  const [playing,setPlaying] = useState(false)
  const [speed,setSpeed] = useState(1)
  const [error,setError] = useState(false)
  const done = time >= track.duration
  const [selected,setSelected] = useState<Cue | undefined>(initial)
  const active = selected ?? track.cues[currentIndex(track.cues,time)]
  const progress = 100*time/track.duration
  const select = useCallback((cue:Cue) => {
    setTime(cue.at)
    if (cue.issue || cue.timing) setPlaying(false)
    setSelected(cue.issue || cue.timing ? cue : undefined)
  },[])
  const markers = useMemo(() => <>
    {track.clicks.map((point,i) => <i key={i} style={{left:100*point.at/track.duration+'%'}}/>)}
    {track.issues.map((cue,i) => <button className="issue-pin" key={i} style={{left:100*cue.at/track.duration+'%',top:i%2 ? 5 : -10}}
      onClick={() => select(cue)} aria-label={'Inspect '+cue.label} title={cue.label}/>)}
  </>,[track,select])
  useEffect(() => {
    if (!playing || done || error) return
    let previous = performance.now(), id = 0
    const tick = (now: number) => {
      const delta = Math.max(0,now-previous)*speed
      previous = now
      setTime(ms => bounded(ms+delta,track.duration))
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  },[playing,speed,track,done,error])
  useEffect(() => { if (done || error) setPlaying(false) },[done,error])

  function toggle() {
    setSelected(undefined)
    if (done) setTime(0)
    setPlaying(done || !playing)
  }
  const jump = useCallback((ms:number) => {
    setSelected(undefined)
    setTime(bounded(ms,track.duration))
  },[track])
  function shortcut(event: KeyboardEvent) {
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return
    if (event.key === 'ArrowLeft') jump(time-5000)
    else if (event.key === 'ArrowRight') jump(time+5000)
    else if (event.key === ' ' && event.target === event.currentTarget) toggle()
    else return
    event.preventDefault()
  }
  const label = done ? 'Replay' : playing ? 'Pause' : 'Play'
  const Action = done ? RotateCcw : playing ? Pause : Play
  return <>
    <div className="player-heading">
      <button className="square" aria-label={fromPerformance ? 'Back to performance' : fromIssues ? 'Back to issues' : eventIndex == null ? 'Back to details' : 'Back to analytics'} onClick={back}><ArrowLeft size={18}/></button>
      <h2 id="session-heading">Session replay</h2>
      <span>{project} · {file.sessionId.slice(0,8)}</span>
      <button className="square" aria-label="Close session" onClick={close}><X size={19}/></button>
    </div>
    {error ? <div className="replay-error" role="alert">This snapshot cannot be replayed. Go back to view activity or export the recording.</div> :
      <div className="player-body" tabIndex={-1} onKeyDown={shortcut}>
        <div className="replay-main">
          {!track.demo && <div className="replay-privacy"><ScanEye size={16}/>Masked SDK replay · Text and site styles were excluded at capture.</div>}
          <Screen track={track} time={time} fail={() => setError(true)}/>
          <div className="player-controls">
            <div className="replay-seek">
              <div className="seek-track"><div style={{width:progress+'%'}}/>
                {markers}
              </div>
              <input type="range" aria-label="Seek replay" min={0} max={track.duration} value={Math.round(time)} step={1}
                aria-valuetext={timestamp(time)} onChange={e => jump(e.target.valueAsNumber)}/>
            </div>
            <div className="player-bar">
              <button className="primary play-toggle" autoFocus aria-label={label} title={label} onClick={toggle}>
                <Action size={16} fill={done ? 'none' : 'currentColor'}/>
              </button>
              <button className="square skip" title="Back 5 seconds" aria-label="Back 5 seconds" onClick={() => jump(time-5000)}><RotateCcw size={20}/>5</button>
              <button className="square skip" title="Forward 5 seconds" aria-label="Forward 5 seconds" onClick={() => jump(time+5000)}><RotateCw size={20}/>5</button>
              <time>{timestamp(time)} <span>/ {timestamp(track.duration)}</span></time>
              <label className="replay-speed">
                <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
                  {[.5,1,1.5,2,4].map(x => <option key={x} value={x}>{x}×</option>)}
                </select><ChevronDown size={13}/>
              </label>
            </div>
          </div>
        </div>
        <Moments track={track} active={active} select={select}/>
      </div>}
  </>
}
