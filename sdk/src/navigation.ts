import { type PageTiming } from './performance.ts'

// A recorder can start either before or after the current document finishes
// loading. The navigation entry is read only after explicit recording consent.
export function observeNavigation(emit:(timing:PageTiming)=>void) {
  let active=true, sent=false
  let timer:number|undefined
  let observer:PerformanceObserver|undefined
  function measure() {
    if (!active || sent) return
    try {
      const nav=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined
      if (!nav?.loadEventEnd) return
      const paint=performance.getEntriesByName('first-contentful-paint','paint')[0]
      const timing:PageTiming = {kind:'Page',load:Math.round(nav.loadEventEnd),
        dom:Math.round(nav.domContentLoadedEventEnd),ttfb:Math.round(nav.responseStart),
        fcp:paint ? Math.round(paint.startTime) : null}
      if (timing.load>86400000 || timing.dom>timing.load || timing.ttfb>timing.dom) return
      sent=true
      observer?.disconnect()
      emit(timing)
    } catch { /* Timing APIs may be disabled in this browser. */ }
  }
  const loaded=()=>{timer=window.setTimeout(measure,0)}
  measure()
  if (!sent) {
    if (document.readyState==='complete') loaded()
    else window.addEventListener('load',loaded,{once:true})
    try {
      observer=new PerformanceObserver(measure)
      observer.observe({type:'navigation',buffered:true})
    } catch { /* The load listener still works without PerformanceObserver. */ }
  }
  return ()=>{
    active=false
    window.removeEventListener('load',loaded)
    window.clearTimeout(timer)
    observer?.disconnect()
  }
}
