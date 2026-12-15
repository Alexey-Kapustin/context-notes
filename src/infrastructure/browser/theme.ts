import type { Theme } from '@entities/settings'

export function watchTheme(
  theme: () => Theme,
  apply: (resolved: 'light' | 'dark') => void,
): { refresh: () => void; stop: () => void } {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  function refresh() {
    let current = theme()
    if (current === 'system') current = dark.matches ? 'dark' : 'light'
    apply(current)
  }
  dark.addEventListener('change', refresh)
  refresh()
  return { refresh, stop: () => dark.removeEventListener('change', refresh) }
}
