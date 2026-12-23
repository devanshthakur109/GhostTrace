import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, BookOpen, Check, CheckCircle2, ChevronDown, CircleAlert, Clock3,
  Database, ExternalLink, Laptop, Monitor, RefreshCw, Server, X,
} from 'lucide-react'
import { runCheck } from './checks.ts'
import type { Check as CheckResult, Service, Trigger } from './checks.ts'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import { Entry } from './entry.tsx'
import './dashboard.css'

const services = [
  { icon: Monitor, name: 'Frontend', tech: 'React + Vite', measurement: 'Page fetch' },
  { icon: Server, name: 'API server', tech: 'Node.js + Express', measurement: 'Round trip' },
  { icon: Database, name: 'Database', tech: 'PostgreSQL · PGlite', measurement: 'Query time' },
]
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' })
const ms = (value: number | null) => value === null ? '—' : value < 0.1 ? '<0.1 ms' : value.toFixed(1) + ' ms'

function ServiceCard({ index, service }: { index: number, service?: Service }) {
  const { icon: Icon, name, tech, measurement } = services[index]
  const state = service?.state ?? 'Checking'
  return <article>
    <div className="service-row">
      <div className={`icon tone-${index}`}><Icon size={21} /></div>
      <div><h3>{name}</h3><div className="tech">{tech}</div></div>
      <span className={`pill ${state}`}><i />{state}</span>
    </div>
    <div className="metric"><Activity size={15}/>{measurement}<span>{ms(service?.ms ?? null)}</span></div>
  </article>
}

function Guide() {
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button className="guide" onClick={() => dialog.current?.showModal()}><BookOpen size={17}/>Setup guide</button>
    <dialog ref={dialog} aria-labelledby="guide-title">
      <div className="dialog-header">
        <h2 id="guide-title">Local setup</h2>
        <button aria-label="Close guide" onClick={() => dialog.current?.close()}><X size={20}/></button>
      </div>
      <p>Open a terminal in the GhostTrace folder. Use Node.js 22.18 or newer.</p>
      <h3>1. Install dependencies</h3>
      <p>Only needed on a fresh copy or after the lockfile changes.</p>
      <code>npm.cmd ci</code>
      <h3>2. Start GhostTrace</h3>
      <code>npm.cmd run dev</code>
      <p>Keep the terminal open. Press Ctrl+C to stop the server. Only run one instance at a time.</p>
      <h3>3. Verify the connection</h3>
      <p>Click Run checks. Each check requests the page and calls the API, which reads a saved record in your local database.</p>
      <a href="/api/health" target="_blank" rel="noreferrer">View API response <ExternalLink size={15}/></a>
    </dialog>
  </>
}

function HealthPage() {
  const [history, setHistory] = useState<CheckResult[]>([])
  const [busy, setBusy] = useState(false)
  const [interval, setIntervalSeconds] = useState(30)
  const pending = useRef(false)

  async function refresh(trigger: Trigger) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const result = await runCheck(trigger)
      setHistory(rows => [result, ...rows].slice(0, 10))
    } finally {
      setBusy(false)
      pending.current = false
    }
  }

  useEffect(() => { void refresh('Page load') }, [])
  useEffect(() => {
    if (!interval) return
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh('Automatic')
    }, interval * 1000)
    return () => window.clearInterval(id)
  }, [interval])

  const latest = history[0]
  const ok = latest?.passed === 3
  const Marker = !latest ? Activity : ok ? Check : CircleAlert
  return <>
    <header><div className="container top">
      <div className="brand"><img src="/ghost.svg" alt="" width="31"/>GhostTrace</div>
      <a className="back" href="#/signup"><Laptop size={16}/>Back to workspace</a>
      <Guide />
    </div></header>
    <main className="container">
      <div className="heading">
        <h1>System health</h1>
        <div className="actions">
          <label className="interval">
            <Clock3 size={16}/>
            <select aria-label="Auto refresh interval" value={interval}
              onChange={event => setIntervalSeconds(Number(event.target.value))}>
              <option value="0">Auto off</option>
              {[10, 30, 60].map(n => <option key={n} value={n}>Auto {n}s</option>)}
            </select><ChevronDown size={15}/>
          </label>
          <button className="run" disabled={busy} onClick={() => refresh('Manual')}>
            <RefreshCw size={16} className={busy ? 'spin' : ''}/>{busy ? 'Checking' : 'Run checks'}
          </button>
        </div>
      </div>
      <section className={`hero ${latest && !ok ? 'degraded' : ''}`} aria-label="Current status">
        <img className="art" src="/stack.svg" alt=""/>
        <div className="summary">
          <div className="marker"><Marker size={24} strokeWidth={2.7} /></div>
          <h2 role="status">{!latest ? 'Checking services…' : ok ? 'All systems operational' : 'Service issue detected'}</h2>
          {latest && <div className="details">
            <span>{latest.passed} of 3 services healthy</span>
            <span>Last checked at {timeFormat.format(latest.time)}</span>
          </div>}
        </div>
      </section>
      <section aria-labelledby="services">
        <h2 id="services">Services</h2>
        <div className="cards">
          {services.map((s, i) => <ServiceCard key={s.name} index={i} service={latest?.services[i]}/>)}
        </div>
      </section>
      <section aria-labelledby="recent">
        <div className="section-head"><h2 id="recent">Recent checks</h2>
          <span>Last 10 checks on this page</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Time</th><th>Trigger</th><th>Services</th><th>Duration</th><th>Result</th></tr></thead>
            <tbody>{history.map(row => <tr key={row.time}>
              <td>{timeFormat.format(row.time)}</td><td>{row.trigger}</td>
              <td>{row.passed} / 3 healthy</td><td>{ms(row.elapsed)}</td>
              <td>{row.passed === 3
                ? <span className="result"><CheckCircle2 size={15}/>Passed</span>
                : <span className="result issue"><CircleAlert size={15}/>Failed</span>}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
      <footer><span>GhostTrace v0.11.0</span><a href="/api/health" target="_blank" rel="noreferrer">Health API <ExternalLink size={13}/></a></footer>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<Entry health={<HealthPage/>}/>)
