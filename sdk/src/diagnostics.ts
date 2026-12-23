import { demoMessages, errorNames, methods, type Issue } from './issues.ts'
import type { RequestTiming } from './performance.ts'

type Failure = Extract<Issue,{kind:'Network'}>
type Exception = Exclude<Issue,Failure>
function coordinate(url:string, line:number, column:number) {
  const base = url.split(/[?#]/)[0].split('/').pop() ?? ''
  const file = ['app.js','index.js','main.js','store.ts','playground.js'].includes(base) ? base :
    /^demo-[\w-]+\.js$/.test(base) ? 'demo.js' : 'script'
  return file + ':' + Math.min(line,99999999) + ':' + Math.min(column,99999999)
}

function framesOf(error:unknown) {
  const frames:string[] = []
  if (error instanceof Error && typeof error.stack === 'string') {
    for (const row of error.stack.slice(0,8192).split('\n').slice(1)) {
      const frame = /(https?:\/\/[^\s]+?):(\d{1,8}):(\d{1,8})\)?$/.exec(row)
      if (frame) frames.push(coordinate(frame[1],Number(frame[2]),Number(frame[3])))
      if (frames.length === 5) break
    }
  }
  return frames
}

function endpoint(input:unknown):Failure['endpoint'] {
  try {
    const source = input instanceof Request ? input.url : input instanceof URL ? input.href : input
    if (typeof source !== 'string') return 'Unknown endpoint'
    const url = new URL(source,document.baseURI)
    if (url.origin !== location.origin) return 'Cross origin'
    return url.pathname === '/api/demo/checkout' || url.pathname === '/api/demo/shipping' ? url.pathname : 'Same origin'
  } catch { return 'Unknown endpoint' }
}
function methodOf(value: unknown) {
  return methods.find(m => typeof value === 'string' && value.toUpperCase() === m) ?? 'OTHER'
}

// Capture only while recording. Never stringify user objects, read response bodies,
// prevent browser errors, or undo another library's later patches.
export function observeIssues(emit:(issue:Issue)=>void, demo:boolean, muted:()=>boolean, timing:(value:RequestTiming)=>void) {
  let active = true, remaining = 100, timingsLeft = 200
  const cleanup = new Set<()=>void>()
  function report(make:()=>Issue) {
    if (!active || remaining <= 0 || muted()) return
    try {
      remaining--
      emit(make())
    } catch { /* Recording cannot change the result of a host operation. */ }
  }
  function exception(kind:Exception['kind'], error:unknown, event?:ErrorEvent) {
    report(() => {
      const value = error instanceof Error ? error.message : error
      const name = errorNames.find(n => error instanceof Error && error.name === n) ?? 'Error'
      const message = demo ? demoMessages.find(s => s === value) ?? null : null
      const frames = framesOf(error)
      if (!frames.length && event?.lineno) frames.push(coordinate(event.filename,event.lineno,event.colno))
      return {kind,name,message,frames}
    })
  }
  const onError = (e:ErrorEvent) => exception('JavaScript',e.error,e)
  const onRejection = (e:PromiseRejectionEvent) => exception('Promise',e.reason)
  window.addEventListener('error',onError)
  window.addEventListener('unhandledrejection',onRejection)
  cleanup.add(() => window.removeEventListener('error',onError))
  cleanup.add(() => window.removeEventListener('unhandledrejection',onRejection))

  function patch<T extends object,K extends keyof T>(host:T,key:K,replacement:T[K]) {
    const original = host[key]
    try {
      host[key] = replacement
      cleanup.add(() => { if (host[key] === replacement) host[key] = original })
    } catch { /* A read-only API stays untouched. */ }
  }
  const originalError = console.error
  patch(console,'error',function(this:Console,...args:unknown[]) {
    exception('Console',args[0])
    return Reflect.apply(originalError,this,args)
  })

  function begin(transport:Failure['transport'], method:unknown, input:unknown) {
    const start = performance.now()
    const target = endpoint(input)
    return (status:number) => {
      if (!active || muted()) return
      const result = {
        transport,method:methodOf(method),endpoint:target,status,
        duration:Math.min(180000,Math.max(0,Math.round(performance.now()-start))),
      }
      // Failed calls already carry a duration on the network issue. Never
      // send a second event for the same failure.
      if (status === 0 || status >= 400) report(() => ({kind:'Network',...result}))
      else if (status>=200 && timingsLeft>0) {
        timingsLeft--
        try { timing({kind:'Request',...result}) } catch { /* Leave the host response intact. */ }
      }
    }
  }

  const fetch = window.fetch
  if (fetch) patch(window,'fetch',function(this:Window,input,init) {
    if (!active || muted()) return Reflect.apply(fetch,this,[input,init])
    const finish = begin('fetch',init?.method ?? (input instanceof Request ? input.method : 'GET'),input)
    const pending = Reflect.apply(fetch,this,[input,init])
    return pending.then(response => {
      if (response.status !== 0) finish(response.status)
      return response
    }, (reason:unknown) => {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) finish(0)
      throw reason
    })
  })

  const prototype = window.XMLHttpRequest?.prototype
  if (prototype) {
    const requests = new WeakMap<XMLHttpRequest,{method:string;url:string|URL}>()
    patch(prototype,'open',new Proxy(prototype.open,{
      apply(original,xhr:XMLHttpRequest,args) {
        const result = Reflect.apply(original,xhr,args)
        requests.set(xhr,{method:args[0],url:args[1]})
        return result
      },
    }))
    const send = prototype.send
    patch(prototype,'send',function(this:XMLHttpRequest,body) {
      const request = requests.get(this)
      if (!request || muted() || !active) return Reflect.apply(send,this,[body])
      const finish = begin('XHR',request.method,request.url)
      const end = (event:Event) => {
        if (event.type==='readystatechange' && (this.readyState!==4 || this.status===0)) return
        detach()
        if (event.type !== 'abort') finish(this.status)
      }
      const types = ['readystatechange','load','error','timeout','abort']
      const detach = () => {
        cleanup.delete(detach)
        for (const type of types) this.removeEventListener(type,end,true)
      }
      // Record before application onload handlers can stop the session or reuse the XHR.
      for (const type of types) this.addEventListener(type,end,true)
      cleanup.add(detach)
      try { return Reflect.apply(send,this,[body]) }
      catch (error) { detach(); throw error }
    })
  }
  return () => {
    active = false
    for (const undo of cleanup) {
      try { undo() } catch { /* Continue removing the other listeners. */ }
    }
    cleanup.clear()
  }
}
