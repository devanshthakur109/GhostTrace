export type User = { id: string; name: string; email: string }
export const colors = ['Lime', 'Blue', 'Violet', 'Orange', 'Rose', 'Teal'] as const
export type Color = typeof colors[number]
export type Draft = { name: string; origin: string; color: Color }
export type Project = Draft & {
  id: string
  archived: boolean
  createdAt: string
  updatedAt: string
}
export type Event = {
  id: string
  action: 'created' | 'updated' | 'archived' | 'restored'
  projectName: string
  projectId: string
  occurredAt: string
}
export type Workspace = { user: User; projects: Project[]; events: Event[] }
