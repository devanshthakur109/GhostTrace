import { useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, CodeXml, Copy, Download, FileCode2, Folder, Package, Plus, ShieldCheck } from 'lucide-react'
import type { Project } from '../../shared/workspace.ts'
import { usePolicy } from './privacy-api.ts'
import './setup.css'

function Code({ value, label }: { value: string; label: string }) {
  const [result, setResult] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setResult('Copied')
    } catch { setResult('Select manually') }
    setTimeout(() => setResult(''), 1800)
  }
  return <div className="snippet">
    <div><span>{label}</span><button aria-label={'Copy ' + label} onClick={copy}>
      {result === 'Copied' ? <Check size={14}/> : <Copy size={14}/>}{result || 'Copy'}
    </button></div>
    <pre>{value.split(/("[^"]*")/).map((part, i) =>
      i % 2 ? <span key={i}>{part}</span> : part)}</pre>
  </div>
}

export function SdkSetup({ projects, create, initial }: { projects: Project[]; create: () => void; initial?:string }) {
  const [selected, setSelected] = useState(initial ?? projects[0]?.id)
  const [npm, setNpm] = useState(false)
  const project = projects.find(p => p.id === selected) ?? projects[0]
  const {policy,error,reload} = usePolicy(project?.id,true)
  if (!project) return <><h1>SDK setup</h1><div className="empty panel no-project">
    <Package size={32}/><h3>Start with a project</h3>
    <p>Create a project to get your installation code.</p>
    <button className="primary" onClick={create}><Plus size={16}/>New project</button>
    <a href="#/archived">Browse archived projects</a>
  </div></>
  if (!policy) return <div className="quiet">{error ? <><p role="alert">{error}</p><button className="subtle" onClick={reload}>Retry</button></> : 'Loading privacy settings…'}</div>
  const pack = 'ghosttrace-sdk-0.11.0.tgz'
  const exclude = policy.exclude
  const js = exclude.length ? ',\n  exclude: '+JSON.stringify(exclude) : ''
  const html = exclude.length ? '\n  data-ghosttrace-exclude="'+exclude.join(' ')+'"' : ''
  const filename = npm ? pack : 'ghosttrace.js'
  const snippet = npm ?
    `import GhostTrace from "ghosttrace-sdk"\n\nconst unmount = GhostTrace.mount({\n  projectId: "${project.id}"${js}\n})` :
    `<script\n  defer\n  src="./ghosttrace.js"\n  data-ghosttrace-project="${project.id}"${html}\n></script>`
  return <div className="sdk-setup">
    <div className="title-line">
      <div><h1>SDK setup</h1><p>Add GhostTrace to a site you control.</p></div>
      <div className="record-actions"><label className="sort choose-project"><Folder size={16}/>
        <select aria-label="SDK project" value={project.id} onChange={e => setSelected(e.target.value)}>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select><ChevronDown size={15}/>
      </label></div>
    </div>
    <div className="sdk-grid">
      <div className="panel instructions">
        <div className="panel-head"><h2>Installation</h2><span>v0.11.0</span></div>
        <div className="steps">
          <div className="formats">
            <button aria-pressed={!npm} onClick={() => setNpm(false)}><CodeXml size={17}/>HTML</button>
            <button aria-pressed={npm} onClick={() => setNpm(true)}><Package size={16}/>npm</button>
          </div>
          <h3><b>1</b>{npm ? 'Install the local package' : 'Download the script'}</h3>
          <p>{npm ? 'Save the archive next to package.json. Run this command in the same folder.' :
            'Place this file next to your HTML page.'}</p>
          <a className="sdk-file" href={'/sdk/' + filename} download={filename}>
            <FileCode2 size={17}/>{filename}<Download size={16}/>
          </a>
          {npm && <Code label="Terminal" value={'npm install ./' + pack}/>}
          <h3><b>2</b>{npm ? 'Mount the recorder' : 'Add the script tag'}</h3>
          <p>{npm ? 'Run once in your browser entry file after the page loads. Call unmount() when leaving the page.' :
            'Paste this into your HTML head. Serve the page on localhost or HTTPS.'}</p>
          <Code key={project.id + filename} label={npm ? 'main.js' : 'index.html'} value={snippet}/>
          <h3><b>3</b>Verify the recording</h3>
          <p>Click <strong>Start recording</strong> on your page, interact with it, then stop and export JSON before leaving.</p>
        </div>
      </div>
      <div className="sdk-side">
        <div className="panel trial">
          <div className="sdk-visual" aria-hidden="true">
            <svg viewBox="0 0 320 140" fill="none">
              <defs>
                <pattern id="sdots" width="14" height="14" patternUnits="userSpaceOnUse">
                  <circle cx="7" cy="7" r="1" fill="#bdfa84" opacity=".22"/>
                </pattern>
                <linearGradient id="box" x2="1" y2="1"><stop stopColor="#4d7536"/><stop offset="1" stopColor="#1a291e"/></linearGradient>
              </defs>
              <rect width="320" height="140" fill="url(#sdots)"/>
              <g stroke="#6a9b52" strokeDasharray="4 4"><path d="M0 91h60l28-28h54M320 49h-60l-28 28h-40M160 4v129"/></g>
              <g fill="#bcfa7b"><circle cx="60" cy="91" r="3"/><circle cx="260" cy="49" r="3"/></g>
              <rect x="114" y="38" width="97" height="78" rx="15" transform="rotate(10 162 76)" fill="#121f15" stroke="#619748"/>
              <g transform="rotate(-9 155 70)">
                <rect x="103" y="27" width="104" height="84" rx="15" fill="url(#box)" stroke="#a6ef78" strokeWidth="1.5"/>
                <path d="M103 47h104" stroke="#a6ef78"/>
                <path d="M116 37h1m7 0h1m7 0h1" stroke="#bcfa7b" strokeWidth="3.5" strokeLinecap="round"/>
                <path d="m141 68-11 10 11 10m28-20 11 10-11 10m-9-25-10 30" stroke="#c6ff8d" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round"/>
              </g>
            </svg>
          </div>
          <h2>SDK playground</h2>
          <p>Try a recording and simulate a failed batch to see automatic retries in action.</p>
          <a className="primary" href={'/sdk/playground.html#' + project.id} target="_blank" rel="noopener noreferrer">Open playground<ArrowUpRight size={17}/></a>
        </div>
        <div className="panel privacy">
          <h3><ShieldCheck size={18}/>Project privacy</h3>
          <p>{exclude.length?'Excluded from capture — '+exclude.join(', '):'Default masking is active.'} <a href={'#/privacy/'+project.id}>Edit settings</a></p>
          <p>Update the snippet on your site after changing exclusions. The SDK works offline.</p>
          {!exclude.includes('diagnostics') && <p>Timings and failures include masked endpoints and HTTP status. Raw messages, request headers and bodies are excluded.</p>}
          <p>Recording starts only after a click. Text and input values are masked. Use <code>data-gt-private</code> to exclude a section.</p>
          <p>These examples keep events in this tab. Nothing uploads automatically.</p>
        </div>
      </div>
    </div>
  </div>
}
