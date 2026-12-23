import type { Exclusion } from '../sdk/src/privacy.ts'

export const periods = [0, 7, 30, 90] as const
export type Period = typeof periods[number]
export type Privacy = {
  projectId: string
  revision: number
  exclude: Exclusion[]
  days: Period
  total: number
  bytes: number
  expired: Record<Period, number>
}
export type Changes = Pick<Privacy, 'exclude' | 'days' | 'revision'> & {
  confirmedCount?: number
}
export type SavedPolicy = { policy: Privacy; deleted: number }
