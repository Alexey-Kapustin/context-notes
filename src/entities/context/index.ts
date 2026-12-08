export type ContextType = 'page' | 'domain' | 'global' | 'custom'
export interface UrlRules {
  stripTracking: boolean
  includeQuery: boolean
  includeHash: boolean
  includeProtocol: boolean
  trimTrailingSlash: boolean
}
export const defaultRules: Readonly<UrlRules> = {
  stripTracking: true,
  includeQuery: true,
  includeHash: false,
  includeProtocol: true,
  trimTrailingSlash: true,
}
export interface ContextSelection {
  type: ContextType
  group: string
  rules: UrlRules
}
export const defaultSelection: ContextSelection = {
  type: 'page',
  group: '',
  rules: defaultRules,
}
export interface ResolvedContext {
  id: string
  type: ContextType
  label: string
}

export function groupName(value: string): string {
  return value.trim().normalize('NFC')
}
export const MAX_GROUP_LENGTH = 100
export function validGroup(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= MAX_GROUP_LENGTH &&
    groupName(name) === name
  )
}
export function isSelection(value: unknown): value is ContextSelection {
  if (!value || typeof value !== 'object') return false
  const { type, group, rules } = value as Partial<ContextSelection>
  return (
    (type === 'page' ||
      type === 'domain' ||
      type === 'global' ||
      type === 'custom') &&
    typeof group === 'string' &&
    (group === '' ? type !== 'custom' : validGroup(group)) &&
    !!rules &&
    (Object.keys(defaultRules) as (keyof UrlRules)[]).every(
      (key) => typeof rules[key] === 'boolean',
    )
  )
}

const trackers = /^(?:utm_.*|gclid|dclid|fbclid|msclkid|yclid)$/i

export function resolveContext(
  href: string,
  selection: ContextSelection = defaultSelection,
): ResolvedContext {
  const { type, group, rules } = selection
  if (type === 'global') return { type, id: 'global', label: 'Все сайты' }
  if (type === 'custom') {
    if (!validGroup(group)) throw new TypeError('Недопустимое название группы')
    return { type, id: 'custom:' + group, label: group }
  }
  const url = new URL(href)
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new TypeError('Требуется HTTP(S)-адрес')
  if (type === 'domain')
    return { type, id: 'domain:' + url.hostname, label: url.hostname }

  const path = rules.trimTrailingSlash
    ? url.pathname.replace(/\/+$/, '') || '/'
    : url.pathname
  const query = new URLSearchParams()
  if (rules.includeQuery) {
    for (const [key, value] of url.searchParams) {
      if (!rules.stripTracking || !trackers.test(key)) query.append(key, value)
    }
    query.sort()
  }
  const search = query.toString()
  const address =
    (rules.includeProtocol ? url.protocol + '//' : '//') +
    url.host +
    path +
    (search ? '?' + search : '') +
    (rules.includeHash ? url.hash : '')
  return { type, id: 'page:' + address, label: address }
}
