import { useEffect, useState } from 'react'
import { request, message } from './api.ts'
import { validExclusions } from '../../sdk/src/privacy.ts'
import type { Privacy } from '../../shared/privacy.ts'

export async function fetchPolicy(id: string) {
  const policy = await request<Privacy>('privacy/'+id)
  if (policy.projectId!==id || !validExclusions(policy.exclude)) throw new Error('Invalid policy')
  return policy
}

export function usePolicy(id?: string, refreshOnFocus=false) {
  const [version, setVersion] = useState(0)
  const [value, setPolicy] = useState<Privacy>()
  const [error, setError] = useState('')
  const reload = () => setVersion(v=>v+1)
  useEffect(()=>{
    if (!id) return
    let active=true
    setPolicy(undefined)
    setError('')
    void fetchPolicy(id).then(result=>{if (active) setPolicy(result)},err=>{if (active) setError(message(err))})
    if (refreshOnFocus) window.addEventListener('focus',reload)
    return ()=>{ active=false; window.removeEventListener('focus',reload) }
  },[id,version,refreshOnFocus])
  return {policy:value?.projectId===id ? value : undefined,setPolicy,error,reload}
}
