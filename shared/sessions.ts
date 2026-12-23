export type SourceFormat = 'ghosttrace-demo-v1' | 'ghosttrace-sdk-v1'
export type EventRecord = { type: number; timestamp: number; data: Record<string, unknown> }
export type SessionFile = {
  sessionId: string
  projectId: string
  format: SourceFormat
  startedAt: number
  durationMs: number
  events: EventRecord[]
}
export type SessionInfo = Omit<SessionFile, 'events'> & {
  eventCount: number
  issueCount: number
  batchCount: number
  originalBytes: number
  storedBytes: number
  savedAt: string
}
export type SessionPage = {
  rows: SessionInfo[]
  total: number
  original: number
  stored: number
  events: number
  pageSize: number
}
export type Receipt = { sessionId: string; complete: boolean; duplicate: boolean }
