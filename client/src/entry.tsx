import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Activity, ArrowRight, Database, Eye, EyeOff, LockKeyhole, Mail, Moon, Sun, UserRound } from 'lucide-react'
import { getWorkspace, message, request, RequestFailure } from './api.ts'
import { Scene } from './scene.tsx'
import { Dashboard } from './workspace.tsx'
import type { Workspace } from '../../shared/workspace.ts'
import './workspace.css'

type Theme = 'light' | 'dark'
const pageFromHash = () => location.hash.slice(2) || 'overview'

export function Brand() {
  return <div className="brand"><img src="/ghost.svg" width="31" alt=""/>GhostTrace</div>
}

function ThemeButton() {
  const [theme, setTheme] = useState<Theme>(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  function change() {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    setTheme(next)
    try { localStorage.setItem('gt_theme', next) } catch { /* Storage may be disabled. */ }
  }
  return <button className="square" aria-label={label} title={label} onClick={change}>
    {theme === 'dark' ? <Sun size={19}/> : <Moon size={19}/>}
  </button>
}

function Auth({ login, onSignedIn }: { login: boolean; onSignedIn: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [show, setShow] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    setError('')
    setBusy(true)
    try {
      await request(login ? 'login' : 'signup', fields)
      await onSignedIn()
    } catch (err) {
      setError(message(err))
    } finally { setBusy(false) }
  }
  return <main className="auth">
    <div className="auth-left">
      <div className="auth-top"><Brand/><ThemeButton/></div>
      <div className="form-area">
        <form onSubmit={submit}>
          <h1>{login ? 'Welcome back' : 'Create your account'}</h1>
          <p>{login ? 'Sign in to your local GhostTrace workspace.' : 'Set up your local GhostTrace workspace.'}</p>
          {!login && <label className="field">Full name
            <span className="entry"><UserRound size={18}/><input name="name" autoComplete="name" required maxLength={60} placeholder="Your name"/></span>
          </label>}
          <label className="field">Email address
            <span className="entry"><Mail size={18}/><input name="email" autoComplete="username" type="email" required maxLength={254} placeholder="you@example.com"/></span>
          </label>
          <div className="field"><label htmlFor="password">Password</label>
            <span className="entry"><LockKeyhole size={18}/>
              <input id="password" name="password" type={show ? 'text' : 'password'} autoComplete={login ? 'current-password' : 'new-password'}
                placeholder={login ? 'Enter your password' : 'At least 10 characters'} required minLength={10} maxLength={128}/>
              <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
                {show ? <EyeOff size={18}/> : <Eye size={18}/>}
              </button>
            </span>
          </div>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="primary auth-submit" disabled={busy}>
            {busy ? 'Please wait…' : login ? 'Sign in' : 'Create account'} <ArrowRight size={17}/>
          </button>
          <div className="alternate">{login ? 'New to GhostTrace?' : 'Already have an account?'}{' '}
            <a href={login ? '#/signup' : '#/login'}>{login ? 'Create account' : 'Sign in'}</a>
          </div>
        </form>
      </div>
      <div className="auth-footer">
        <span><Database size={14}/>Data stays on this device</span>
        <a href="#/health"><Activity size={15}/>System health</a>
      </div>
    </div>
    <div className="illustration" aria-hidden="true"><Scene/></div>
  </main>
}

try {
  document.documentElement.dataset.theme = localStorage.getItem('gt_theme') === 'light' ? 'light' : 'dark'
} catch { /* Use dark mode. */ }

export function Entry({ health }: { health: ReactNode }) {
  const [page, setPage] = useState(pageFromHash)
  const [data, setData] = useState<Workspace | null>()
  const [error, setError] = useState('')
  const sequence = useRef(0)
  async function load() {
    const current = ++sequence.current
    try {
      const next = await getWorkspace()
      if (current === sequence.current) { setData(next); setError('') }
    } catch (err) {
      if (current !== sequence.current) return
      if (err instanceof RequestFailure && err.status === 401) { setData(null); setError('') }
      else setError(message(err))
    }
  }
  useEffect(() => {
    const change = () => setPage(pageFromHash())
    const focus = () => { void load() }
    void load()
    addEventListener('hashchange', change)
    addEventListener('focus', focus)
    return () => {
      removeEventListener('hashchange', change)
      removeEventListener('focus', focus)
    }
  }, [])
  const login = page === 'login' || (location.hash !== '' && page !== 'signup')
  const name = page === 'health' ? 'System health' : data ? 'Workspace' : login ? 'Sign in' : 'Create account'
  useEffect(() => { document.title = name + ' · GhostTrace' }, [name])

  if (page === 'health') return health
  if (error) return <main className="fallback"><Brand/><p role="alert">{error}</p>
    <button className="primary" onClick={load}>Retry</button><a href="#/health">System health</a></main>
  if (data === undefined) return <div className="fallback"><Brand/></div>
  if (!data) return <Auth key={page} login={login} onSignedIn={async () => {
    if (!page.startsWith('sessions/') && !/^(analytics|issues|performance|privacy|sdk|recorder)(\/|$)/.test(page)) location.hash = '/overview'
    await load()
  }}/>
  return <Dashboard key={data.user.id} data={data} reload={load} page={page} theme={<ThemeButton/>} brand={<Brand/>}/>
}
