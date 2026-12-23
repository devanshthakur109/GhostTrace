import type { Receipt, SessionFile } from '../../shared/sessions.ts'
declare global {
  interface Window {
    saveGhostTraceSession(file: SessionFile, progress?: (sequence: number, count: number) => void): Promise<Receipt>
  }
}
