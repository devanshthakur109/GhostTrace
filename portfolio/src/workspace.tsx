import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Activity, Archive, ArchiveRestore, ArrowRight, Check, ChevronDown, ChevronRight, Clock3, Layers, ChartColumn, ListChecks, Gauge, ShieldCheck,
  CircleDot, CodeXml, Folder, FolderOpen, FolderPlus, LayoutGrid, LogOut, Menu, Pencil, Plus, Search, X,
} from 'lucide-react'
import { resetDemo } from './portfolio.js'
import { ProjectDialog } from './project.tsx'
import { RecorderPage } from './recorder.tsx'
import { SdkSetup } from './setup.tsx'
import { Sessions } from './sessions.tsx'
import { AnalyticsPage } from './analytics.tsx'
import { IssuesPage } from './issues.tsx'
import { PerformancePage } from './performance.tsx'
import { PrivacyPage } from './privacy.tsx'
import type { Project, Workspace } from '../../shared/workspace.ts'

const nav = [
  { id: 'overview', name: 'Overview', icon: LayoutGrid },
  { id: 'projects', name: 'Projects', icon: Folder },
  { id: 'recorder', name: 'Recorder', icon: CircleDot },
  { id: 'sessions', name: 'Sessions', icon: Layers },
  { id: 'analytics', name: 'Analytics', icon: ChartColumn },
  { id: 'issues', name: 'Issues', icon: ListChecks },
  { id: 'performance', name: 'Performance', icon: Gauge },
  { id: 'privacy', name: 'Privacy', icon: ShieldCheck },
  { id: 'sdk', name: 'SDK setup', icon: CodeXml },
  { id: 'archived', name: 'Archived', icon: Archive },
]
const verbs = { created: FolderPlus, archived: Archive, restored: ArchiveRestore, updated: Pencil }
const stamp = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const date = (value: string) => stamp.format(new Date(value))
const recent = (p: Project) => Date.now() - Date.parse(p.createdAt) < 7 * 86400000

function Rows({ projects, edit }: { projects: Project[]; edit: (p: Project) => void }) {
  return projects.map(p => <button key={p.id} className="project-row" onClick={() => edit(p)}>
    <span className={'project-icon c-' + p.color}>{[...p.name][0]?.toUpperCase()}</span>
    <span className="row-text"><strong>{p.name}</strong><span>{p.origin || 'No website added'}</span></span>
    <span className="updated">{date(p.updatedAt)}</span><ChevronRight size={17}/>
  </button>)
}

function Empty({ create }: { create: () => void }) {
  return <div className="empty">
    <img src="/stack.svg" alt=""/>
    <h3>Create your first project</h3>
    <p>Give your app a name. You can add its URL later.</p>
    <button className="primary" onClick={create}><Plus size={17}/>Create project</button>
  </div>
}

type Props = { data: Workspace; reload: () => Promise<void>; page: string; theme: ReactNode; brand: ReactNode }

export function Dashboard({ data, reload, page, theme, brand }: Props) {
  const { projects, events, user } = data
  const replayId = /^sessions\/(example|[0-9a-f-]{36})\/replay$/.exec(page)?.[1]
  const analytics = /^analytics(\/example)?(?:\/replay\/(example|[0-9a-f-]{36})\/(\d{1,4}))?$/.exec(page)
  const issues = /^issues(\/example)?(?:\/(example|[0-9a-f-]{36})\/(\d{1,4}))?$/.exec(page)
  const perf = /^performance(\/example)?(?:\/replay\/(example|[0-9a-f-]{36})\/(\d{1,4}))?$/.exec(page)
  const target = /^(privacy|sdk|recorder)\/([0-9a-f-]{36})$/.exec(page)
  const selected = nav.find(n => n.id === (perf ? 'performance' : issues ? 'issues' : analytics ? 'analytics' : replayId ? 'sessions' : target?.[1] ?? page)) ?? nav[0]
  const overview = selected.id === 'overview'
  const archived = selected.id === 'archived'
  const active = projects.filter(p => !p.archived)
  const archiveCount = projects.length - active.length
  const [editing, setEditing] = useState<Project | 'new' | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('recent')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const drawer = useRef<HTMLDialogElement>(null)
  const create = () => setEditing('new')

  useEffect(() => {
    setSearch('')
    setSort('recent')
    setEditing(null)
    drawer.current?.close()
  }, [page])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(''), 3000)
    return () => clearTimeout(id)
  }, [notice])

  const results = projects.filter(p => p.archived === archived &&
    (p.name + ' ' + p.origin).toLowerCase().includes(search.trim().toLowerCase()))
  if (sort === 'name') results.sort((a,b) => a.name.localeCompare(b.name))
  if (sort === 'created') results.sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))


  const sidebar = <>
    <div className="side-top">{brand}<button aria-label="Close menu" className="mobile square" onClick={() => drawer.current?.close()}><X size={18}/></button></div>
    <div className="side-label">Workspace</div>
    <nav aria-label="Workspace">
      {nav.map(({ id, name, icon: Icon }) =>
        <a href={'#/' + id} key={id} aria-current={id === selected.id ? 'page' : undefined} onClick={() => drawer.current?.close()}>
          <Icon size={18}/>{name}
          {(id === 'projects' || id === 'archived') && <small>{id === 'projects' ? active.length : archiveCount}</small>}
        </a>)}
    </nav>
    <div className="side-bottom">
      <a href="#/sessions/example/replay"><Activity size={18}/>Example replay</a>
      <button onClick={resetDemo}><LogOut size={18}/>Reset demo</button>
    </div>
    <div className="account">
      <span className="avatar">{user.name.split(/\s+/).slice(0,2).map(n => [...n][0]).join('').toUpperCase()}</span>
      <span className="row-text"><strong>{user.name}</strong><span title={user.email}>{user.email}</span></span>
    </div>
  </>

  return <div className="workspace">
    <aside>{sidebar}</aside>
    <dialog ref={drawer} className="drawer" aria-label="Menu">{sidebar}</dialog>
    <div className="workspace-main">
      <div className="bar">
        <button className="mobile square" aria-label="Open menu" onClick={() => drawer.current?.showModal()}><Menu size={20}/></button>
        <span>Workspace</span><ChevronRight size={15}/>{selected.name}
        {theme}
      </div>
      <main className="content">
        {perf ? <PerformancePage key={perf[1] || 'live'} projects={projects} sample={!!perf[1]} replayId={perf[2]} eventIndex={Number(perf[3])}/> :
         issues ? <IssuesPage key={issues[1] || 'live'} projects={projects} sample={!!issues[1]} focusId={issues[2]} eventIndex={Number(issues[3])}/> :
         analytics ? <AnalyticsPage key={analytics[1] || 'live'} projects={projects} sample={!!analytics[1]} replayId={analytics[2]} eventIndex={Number(analytics[3])}/> :
         selected.id === 'sessions' ? <Sessions projects={projects} replayId={replayId}/> :
         selected.id === 'privacy' ? <PrivacyPage projects={projects} id={target?.[2]} create={create}/> :
         selected.id === 'sdk' ? <SdkSetup projects={active} create={create} initial={target?.[2]}/> :
         selected.id === 'recorder' ? <RecorderPage projects={active} create={create} initial={target?.[2]}/> : <>
        <div className="title-line">
          <div>
            <h1>{selected.name}</h1>
            <p>{overview ? 'Session replay & crash debugging · Interactive demo' :
              archived ? 'Restore a project to move it back to your active list.' : 'Select a project to view its ID or edit settings.'}</p>
          </div>
          {!archived && <div className="record-actions">
            {overview && active.length > 0 && <a className="subtle" href="#/recorder"><CircleDot size={17}/>Open recorder</a>}
            <button className="primary" onClick={create}><Plus size={18}/>New project</button>
          </div>}
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        {overview ? <>
          <section className="tour">
            <div><small>Checkout incident · HTTP 503</small>
              <h2>Why did checkout fail?</h2>
              <p>Replay a shopper’s last clicks, find the failed API call and inspect the JavaScript error on the same timeline.</p>
              <a className="primary" href="#/sessions/example/replay">Watch replay</a>
              <a href="#/issues">Inspect issues</a>
            </div>
            <svg viewBox="0 0 240 150" aria-hidden="true">
              <rect x="4" y="7" width="232" height="136" rx="13" fill="#111911" stroke="#58724c"/>
              {[38,66,94,122].map(y=><path key={y} d={'M20 '+y+'h200'} stroke="#263824"/>)}
              <path d="M20 88h30l7-12 9 15 14-33 14 47 15-22h27l12-11 9 13 12-56 13 82 9-26h29" stroke="#bcfa7b" strokeWidth="3" fill="none"/>
              <path d="M169 18v113" stroke="#ff9787" strokeDasharray="4 4"/><circle cx="169" cy="29" r="6" fill="#ff9787"/>
            </svg>
          </section>
          <div className="stats">
            {[
              { label: 'Active projects', icon: FolderOpen, count: active.length, tone: 'Lime' },
              { label: 'New in the last 7 days', icon: Clock3, count: projects.filter(recent).length, tone: 'Blue' },
              { label: 'Archived projects', icon: Archive, count: archiveCount, tone: 'Violet' },
            ].map(({ label, icon: Icon, count, tone }) => <div key={tone} className={'panel stat c-' + tone}>
              <span className="project-icon"><Icon size={20}/></span>
              <div><span>{label}</span><strong>{count}</strong></div>
            </div>)}
          </div>
          <div className="columns">
            <div className="panel">
              <div className="panel-head"><h2>Recent projects</h2><a href="#/projects">View all <ArrowRight size={14}/></a></div>
              {active.length ? <Rows projects={active.slice(0,5)} edit={setEditing}/> :
                archiveCount ? <div className="empty"><h3>No active projects</h3><a href="#/archived">Browse archived projects</a></div> :
                <Empty create={create}/>}
            </div>
            <div className="panel">
              <div className="panel-head"><h2>Activity</h2><Activity size={17}/></div>
              {events.length === 0 && <div className="quiet"><Clock3 size={24}/><h3>No activity yet</h3><p>Project changes will appear here.</p></div>}
              {events.map(event => {
                const Icon = verbs[event.action]
                return <div key={event.id} className="event">
                  <span><Icon size={15}/></span>
                  <div className="row-text">
                    <strong>{event.projectName}</strong>
                    <span>{event.action} · {date(event.occurredAt)}</span>
                  </div>
                </div>
              })}
            </div>
          </div>
          <p className="tour-note">Sample sessions and edits stay in this browser. Try the recorder with sample text only. Reset demo restores the examples.</p>
        </> : <>
          <div className="filters">
            <span className="entry"><Search size={17}/><input aria-label="Search projects" placeholder="Search projects" type="search"
              value={search} onChange={e => setSearch(e.target.value)}/></span>
            <label className="sort"><select aria-label="Sort projects" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="recent">Last updated</option><option value="name">Name A–Z</option><option value="created">Newest first</option>
            </select><ChevronDown size={16}/></label>
          </div>
          <div className="panel">
            {results.length ? <Rows projects={results} edit={setEditing}/> :
              search ? <div className="empty"><h3>No matches</h3><button className="subtle" onClick={() => setSearch('')}>Clear search</button></div> :
              archived ? <div className="quiet"><Archive size={25}/><h3>No archived projects</h3><p>You can archive a project from its settings.</p></div> :
              !projects.length ? <Empty create={create}/> : <div className="empty"><h3>No active projects</h3><a href="#/archived">Browse archived projects</a></div>}
          </div>
        </>}
        </>}
      </main>
    </div>
    {editing && <ProjectDialog current={editing === 'new' ? undefined : editing}
      close={() => setEditing(null)} expired={reload}
      saved={async text => {
        setEditing(null)
        setSearch('')
        await reload()
        setNotice(text)
      }}/>}
    {notice && <div className="notice" role="status"><Check size={17}/>{notice}</div>}
  </div>
}
