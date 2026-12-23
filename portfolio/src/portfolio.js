// Browser-only portfolio sandbox. Never send API calls to the static host.
import failure from './demo/failure.json'
import timing from './demo/timing.json'
import {calendar,indexBatch,summarize,groupIdentity} from '../../shared/analytics.ts'
import {samples,combine} from '../../shared/performance.ts'
import {initialState,statuses,priorities} from '../../shared/management.ts'
const key='ghosttrace-demo-v1'
const now=()=>new Date().toISOString()
const uid=()=>crypto.randomUUID()
const projectId='f6618131-c5b4-45a3-9b51-1045561ab520'
const user={name:'Demo Workspace',email:'Browser-only demo',id:'demo'}
const pending=new Map()
const response=(body,status=200)=>Response.json(body,{status})
const error=(error,status=400)=>response({error},status)
const size=value=>new TextEncoder().encode(JSON.stringify(value)).length
const startProject=(name,color,origin='',id=uid())=>({name,color,origin,id,createdAt:now(),updatedAt:now(),archived:false})
function entry(file) {
  const {events,...header}=file
  const originalBytes=size(events)
  return {file,meta:{...header,eventCount:events.length,batchCount:Math.ceil(events.length/200),
    originalBytes,storedBytes:originalBytes,issueCount:indexBatch(events,0).length,savedAt:now()}}
}
function seed() {
  const projects=[startProject('Checkout Demo','Lime','',projectId)]
  const files=[failure,timing,timing,failure,failure,timing].map((source,i)=>{
    const startedAt=Date.now()-[10,58,780,1540,4330,7220][i]*60000
    const events=source.events.map(e=>({...e,timestamp:startedAt+(e.timestamp-source.startedAt)}))
    const item=entry({...source,projectId,startedAt,sessionId:uid(),events})
    item.meta.savedAt=new Date(startedAt+source.durationMs).toISOString()
    return item
  })
  return {projects,files,events:[],policies:{},states:{}}
}
function store(db){localStorage.setItem(key,JSON.stringify(db))}
function load(){
  const raw=localStorage.getItem(key)
  const db=raw?JSON.parse(raw):seed()
  const len=db.files.length
  db.files=db.files.filter(({meta:m})=>{
    const days=db.policies[m.projectId]?.days
    return !days||Date.now()-Date.parse(m.savedAt)<days*86400000
  })
  if(!raw||len!==db.files.length)store(db)
  return db
}
function policy(db,id) {
  const rows=db.files.filter(x=>x.meta.projectId===id)
  const expired={0:0}
  for(const n of [7,30,90])expired[n]=rows.filter(x=>Date.now()-Date.parse(x.meta.savedAt)>=n*86400000).length
  return {projectId:id,revision:0,days:0,exclude:[],...db.policies[id],expired,total:rows.length,
    bytes:rows.reduce((sum,x)=>sum+x.meta.storedBytes,0)}
}
const nativeFetch=window.fetch.bind(window)
window.fetch=async function(input,init={}){
  const url=new URL(input instanceof Request?input.url:input,location.href)
  if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return nativeFetch(input,init)
  const path=url.pathname.slice(5)
  const [route,id]=path.split('/')
  const method=init.method||'GET'
  const q=Object.fromEntries(url.searchParams)
  if(path==='demo/checkout')return error('Demo checkout unavailable',503)
  if(path==='demo/shipping'){
    await new Promise(resolve=>setTimeout(resolve,q.slow?1350:80))
    return response({estimate:4})
  }
  if(path==='health')return response({api:'ok',database:'ok'})
  try {
    const db=load()
    const b=JSON.parse(init.body||'{}')
    const save=result=>{store(db);return response(result)}
    const missing=()=>error('Item not found in this browser.',404)
    const project=db.projects.find(p=>p.id===id)
    if(route==='workspace')return response({user,projects:db.projects,events:db.events.slice(0,6)})
    if(route==='projects'){
      if(id&&!project)return missing()
      if(b.name&&db.projects.some(p=>p.id!==id&&p.name.toLowerCase()===b.name.toLowerCase()))return error('Project name already used.',409)
      const p=project||startProject(b.name,b.color,b.origin)
      if(!project)db.projects.unshift(p)
      else Object.assign(p,b,{updatedAt:now()})
      const action=!id?'created':b.archived===undefined?'updated':b.archived?'archived':'restored'
      db.events.unshift({id:uid(),action,projectId:p.id,projectName:p.name,occurredAt:now()})
      return save({id:p.id})
    }
    if(route==='privacy'){
      if(!project)return missing()
      const p=policy(db,id)
      if(method==='GET')return response(p)
      if(p.revision!==b.revision||(b.days&&b.days!==p.days&&b.confirmedCount!==p.expired[b.days]))return error('Reload settings and review changes.',409)
      db.policies[id]={days:b.days,exclude:b.exclude,revision:b.revision+1}
      store(db)
      const next=policy(load(),id)
      return response({policy:next,deleted:p.total-next.total})
    }
    if(path==='events/batch'){
      if(!db.projects.some(p=>p.id===b.projectId&&!p.archived))return error('Select an active demo project. Only import exports from this browser demo.')
      const sid=b.sessionId
      if(!/^[0-9a-f-]{36}$/.test(sid)||b.eventCount>5000)return error('Invalid recording.')
      if(db.files.some(x=>x.meta.sessionId===sid))return response({sessionId:sid,complete:true,duplicate:true})
      const events=b.sequence===0?[]:pending.get(sid)
      if(!events||events.length!==b.sequence*200)return error('Retry the full recording.')
      if(b.events.some(e=>!e?.data||!Number.isFinite(e.timestamp)||(e.type===3&&e.data.source===5&&!/^[*]*$/.test(e.data.text))))return error('Invalid or unmasked event.')
      events.push(...b.events)
      const complete=events.length===b.eventCount
      if(complete){
        pending.delete(sid)
        if(!events.some(e=>e.type===2&&e.data.node)||size(events)>5249000)return error('Invalid snapshot or too large.')
        db.files.unshift(entry({sessionId:sid,projectId:b.projectId,events,startedAt:b.startedAt,format:b.format,durationMs:b.durationMs}))
        store(db)
      } else pending.set(sid,events)
      return response({sessionId:sid,complete,duplicate:false})
    }
    const records=db.files.filter(x=>!q.project||x.meta.projectId===q.project)
    if(route==='sessions'){
      if(id){
        const row=records.find(x=>x.meta.sessionId===id)
        if(!row)return missing()
        if(method==='DELETE'){db.files=db.files.filter(x=>x!==row);return save({ok:true})}
        return response(q.details?row:row.file)
      }
      const all=records.map(x=>x.meta).filter(m=>(!q.format||q.format===m.format)&&(!q.issues||m.issueCount))
      const i=((Number(q.page)||1)-1)*10
      const sum=k=>all.reduce((n,m)=>n+m[k],0)
      return response({total:all.length,original:sum('originalBytes'),stored:sum('storedBytes'),events:sum('eventCount'),rows:all.slice(i,i+10),pageSize:10})
    }
    const indexed=records.map(({file:f})=>({id:f.sessionId,projectId:f.projectId,startedAt:f.startedAt,hits:indexBatch(f.events,0)}))
    const days=calendar(Number(q.days)||7,Date.now())
    if(route==='analytics')return response(summarize(indexed,days,Date.now()))
    if(route==='performance')return response(indexed.flatMap(({hits,...m},i)=>m.startedAt<days[0]?[]:
      combine(samples(records[i].file.events,0),hits).map(row=>({...m,...row}))))
    if(route==='issues'){
      if(method==='GET')return response(summarize(indexed,[0],Date.now()).groups.map(g=>({...g,state:db.states[g.key]||initialState()})))
      const r=indexed.find(x=>x.id===b.sessionId)
      const hit=r?.hits.find(x=>x.event===b.event)
      if(!hit||!statuses.includes(b.status)||!priorities.includes(b.priority))return missing()
      const k=groupIdentity(r.projectId,hit.issue).key
      if((db.states[k]?.revision||0)!==b.revision)return error('Refresh to load the latest changes.',409)
      db.states[k]={status:b.status,priority:b.priority,notes:b.notes,revision:b.revision+1,updatedAt:Date.now()}
      return save(db.states[k])
    }
    return missing()
  }catch{return error('Could not use browser storage. Allow site data or free some space.')}
}
export function resetDemo(){
  if(confirm('Reset the demo? This removes all GhostTrace demo sessions and edits in this browser.')) {
    localStorage.removeItem(key)
    location.replace('/#/overview')
    location.reload()
  }
}
