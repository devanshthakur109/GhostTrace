import type { Group } from './analytics.ts'

export const statuses = ['Open','In Progress','Resolved'] as const
export const priorities = ['Critical','High','Medium','Low'] as const
export const noteLimit = 2000
export type IssueFields = {
  status: typeof statuses[number]
  priority: typeof priorities[number]
  notes: string
}
export type IssueState = IssueFields & {
  revision:number
  updatedAt:number | null
}
export type ManagedGroup = Group & { state:IssueState }

export function initialState():IssueState {
  return {status:'Open',priority:'Medium',notes:'',revision:0,updatedAt:null}
}
