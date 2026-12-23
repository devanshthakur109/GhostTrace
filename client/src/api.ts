import type { Workspace } from '../../shared/workspace.ts'

export class RequestFailure extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function request<T = { ok: true }>(path: string, data?: object, method = 'POST'): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      method: data ? method : 'GET',
      headers: data ? { 'Content-Type': 'application/json' } : {},
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    })
  } catch {
    throw new RequestFailure(0, 'Cannot reach GhostTrace. Check that your local server is running.')
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    throw new RequestFailure(response.status, result?.error ?? 'An error occurred. Please try again.')
  }
  return result as T
}

export const getWorkspace = () => request<Workspace>('workspace')
export const message = (error: unknown) => error instanceof RequestFailure ? error.message : 'Something went wrong. Please try again.'
