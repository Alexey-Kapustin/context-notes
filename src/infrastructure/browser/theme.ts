import type { Theme } from '../../entities/settings'

export function watchTheme(
  theme: () => Theme,
  apply: (resolved: 'light' | 'dark') => void,
): { refresh: () => void; stop: () => void } {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  function refresh() {
    const current = theme()
    apply(current === 'system' ? (dark.matches ? 'dark' : 'light') : current)
  }
  dark.addEventListener('change', refresh)
  refresh()
  return { refresh, stop: () => dark.removeEventListener('change', refresh) }
}
