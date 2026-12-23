// This wire format also runs in the server validator. No browser globals here.
export const issueTag = 'ghosttrace.issue.v1'
export const errorNames = ['Error','TypeError','RangeError','SyntaxError','ReferenceError','URIError','EvalError','AggregateError','DOMException'] as const
export const methods = ['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS','OTHER'] as const
export const endpoints = ['/api/demo/checkout','/api/demo/shipping','Same origin','Cross origin','Unknown endpoint'] as const
export const demoMessages = ['Checkout service unavailable','Cannot confirm an incomplete checkout'] as const
export type Issue =
  | {kind:'Network'; transport:'fetch'|'XHR'; method:typeof methods[number]; endpoint:typeof endpoints[number]; status:number; duration:number}
  | {kind:'JavaScript'|'Promise'|'Console'; name:typeof errorNames[number]; message:typeof demoMessages[number]|null; frames:string[]}

export function isIssue(value: unknown): value is Issue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const p = value as Issue
  if (p.kind === 'Network') {
    return Object.keys(p).length === 6 && ['fetch','XHR'].includes(p.transport) &&
      methods.includes(p.method) && endpoints.includes(p.endpoint) &&
      Number.isInteger(p.status) && (p.status === 0 || (p.status >= 400 && p.status <= 599)) &&
      Number.isInteger(p.duration) && p.duration >= 0 && p.duration <= 180000
  }
  return Object.keys(p).length === 4 && ['Console','JavaScript','Promise'].includes(p.kind) &&
    errorNames.includes(p.name) && (p.message === null || demoMessages.includes(p.message)) &&
    Array.isArray(p.frames) && p.frames.length <= 5 && p.frames.every(s => typeof s === 'string' &&
      /^(?:script|store\.ts|demo\.js|playground\.js|index\.js|app\.js|main\.js):\d{1,8}:\d{1,8}$/.test(s))
}

export function issueFrom(event: {type:number;data:unknown}): Issue | undefined {
  const data = event.data as {tag?:unknown;payload?:unknown}
  if (event.type === 5 && data?.tag === issueTag && isIssue(data.payload)) return data.payload
}

export function issueLabel(issue:Issue) {
  if (issue.kind === 'Network') return issue.method + ' ' + issue.endpoint + ' · ' + (issue.status || 'Network failure')
  return issue.message ?? (issue.kind === 'Console' ? 'console.error' :
    issue.kind === 'Promise' ? 'Unhandled ' + issue.name : 'Uncaught ' + issue.name)
}
