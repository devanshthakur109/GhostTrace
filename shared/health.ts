export interface Health {
  api: 'ok'
  database: 'ok' | 'unavailable'
  databaseMs: number | null
  uptimeSeconds: number
  checkedAt: string
}
