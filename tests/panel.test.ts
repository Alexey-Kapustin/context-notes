import { expect, test } from 'vitest'
import {
  fromPoint,
  placement,
  isTabPanel,
  initialPanel,
} from '../src/entities/panel'

test('dragging saves the nearest horizontal and vertical edges', () => {
  const pos = fromPoint(620, 580, 340, 180, 1000, 800)
  expect(pos).toEqual({
    side: 'right',
    vertical: 'bottom',
    offsetX: 40,
    offsetY: 40,
  })
  expect(placement(pos, 340, 180, 900, 700)).toEqual({ left: 520, top: 480 })
})
test('keeps dragged and restored panels within the viewport', () => {
  const pos = fromPoint(-900, 999, 320, 120, 400, 300)
  expect(placement(pos, 320, 120, 400, 300)).toEqual({ left: 0, top: 180 })
  expect(placement(initialPanel.position, 340, 200, 300, 150)).toEqual({
    left: 0,
    top: 0,
  })
})
test('validates tab settings before writing or restoring them', () => {
  expect(isTabPanel(initialPanel)).toBe(true)
  for (const patch of [
    { width: Infinity },
    { position: null },
    { mode: 'pinned' },
    { visibility: 'invalid' },
  ]) {
    expect(isTabPanel({ ...initialPanel, ...patch })).toBe(false)
  }
})

test('activation re-reads the current URL and shared mode without replacing the tab context', async () => {
  const { createPanelController } = await import('../src/app/panel/controller')
  const { vi } = await import('vitest')
  const { defaultSelection } = await import('../src/entities/context')
  const tab = {
    ...initialPanel,
    context: { ...defaultSelection, type: 'domain' as const },
  }
  vi.stubGlobal('location', new URL('https://a.example/'))
  try {
    let shared: import('../src/entities/panel').Mode = 'pinned'
    const c = createPanelController({
      apply: async () => ({ tab, panel: tab, mode: shared }),
      watch: () => {},
    })
    await c.initialized
    expect(c.context.value.id).toBe('domain:a.example')
    vi.stubGlobal('location', new URL('https://b.example/'))
    await c.refresh(true)
    expect(c.context.value.id).toBe('domain:b.example')
    shared = 'global'
    await c.restore()
    expect(c.context.value.id).toBe('global')
    expect(c.selection.value.type).toBe('domain')
  } finally {
    vi.unstubAllGlobals()
  }
})
