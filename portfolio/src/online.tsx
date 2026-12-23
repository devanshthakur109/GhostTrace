import {createRoot} from 'react-dom/client'
import {useState,useEffect} from 'react'
import {Sun,Moon} from 'lucide-react'
import {Dashboard} from './workspace'
import {getWorkspace,message} from './api'
import type {Workspace} from '../../shared/workspace'
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './style.css'
import './workspace.css'
import './dashboard.css'
import './online.css'

const route=()=>location.hash.slice(2)||'overview'
function Demo(){
  const [data,setData]=useState<Workspace>()
  const [error,setError]=useState('')
  const [page,setPage]=useState(route)
  const [light,setLight]=useState(false)
  async function load(){
    try{setData(await getWorkspace());setError('')}
    catch(e){setError(message(e))}
  }
  useEffect(()=>{
    const update=()=>{setPage(route());window.scrollTo(0,0)}
    void load()
    window.addEventListener('hashchange',update)
    window.addEventListener('focus',load)
    return ()=>{window.removeEventListener('hashchange',update);window.removeEventListener('focus',load)}
  },[])
  if(error)return <main className="fallback">{error}<button className="primary" onClick={load}>Retry</button></main>
  if(!data)return <main className="fallback">Loading GhostTrace…</main>
  const theme=<button className="square" aria-label="Toggle theme" onClick={()=>{
    document.documentElement.dataset.theme=light?'dark':'light';setLight(!light)
  }}>{light?<Moon size={18}/>:<Sun size={18}/>}</button>
  return <Dashboard data={data} page={page} reload={load} theme={theme} brand={<a className="brand" href="#/overview"><img width="31" src="/ghost.svg" alt=""/>GhostTrace</a>}/>
}
createRoot(document.getElementById('root')!).render(<Demo/>)
