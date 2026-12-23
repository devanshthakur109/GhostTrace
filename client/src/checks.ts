import type { Health } from '../../shared/health.ts'

export type Trigger = 'Page load' | 'Automatic' | 'Manual'
export type State = 'Healthy' | 'Offline' | 'Unknown' | 'Checking'
export interface Service {
  state: State
  ms: number | null
}
export interface Check {
  time: number
  trigger: Trigger
  services: [Service, Service, Service]
  passed: number
  elapsed: number
}

async function checkFrontend(): Promise<Service> {
  const start = performance.now()
  try {
    const res = await fetch('/index.html', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (res.ok && (await res.text()).includes('content="GhostTrace"')) {
      return { state: 'Healthy', ms: performance.now() - start }
    }
  } catch { /* Connection timed out or the page is unavailable. */ }
  return { state: 'Offline', ms: null }
}

async function checkApi(): Promise<[Service, Service]> {
  const start = performance.now()
  try {
    const res = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    const data: Health = await res.json()
    if ((res.ok || res.status === 503) && data.api === 'ok') {
      return [
        { state: 'Healthy', ms: performance.now() - start },
        { state: data.database === 'ok' ? 'Healthy' : 'Offline', ms: data.databaseMs },
      ]
    }
  } catch { /* Without the API there is no independent database observation. */ }
  return [{ state: 'Offline', ms: null }, { state: 'Unknown', ms: null }]
}

export async function runCheck(trigger: Trigger): Promise<Check> {
  const start = performance.now()
  const [frontend, [api, database]] = await Promise.all([checkFrontend(), checkApi()])
  const services: Check['services'] = [frontend, api, database]
  return {
    time: Date.now(), trigger, services,
    passed: services.filter(s => s.state === 'Healthy').length,
    elapsed: performance.now() - start,
  }
}
