export const exclusions = ['forms', 'pointer', 'diagnostics'] as const
export type Exclusion = typeof exclusions[number]

export function validExclusions(value: unknown): value is Exclusion[] {
  return Array.isArray(value) && value.length <= exclusions.length &&
    value.every(key => exclusions.includes(key)) && new Set(value).size === value.length
}
