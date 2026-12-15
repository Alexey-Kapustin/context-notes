import 'fake-indexeddb/auto'
import { NotesDatabase } from '@infrastructure/database'
import { readShared, writePreferences } from '@infrastructure/database/settings'
import { defaults } from '@entities/settings'
import { afterEach, expect, test, vi } from 'vitest'
import { listenForPanelSession } from '@infrastructure/browser/panel-session'
import {
  PANEL_CHANGED,
  PANEL_COMMAND,
  TAB_ACTIVATED,
  type PanelCommand,
  type PanelSnapshot,
} from '@infrastructure/messaging/panel-sync'
import { initialPanel } from '@entities/panel'
import { defaultSelection } from '@entities/context'

function area() {
  const rows: Record<string, unknown> = {}
  return {
    get: async (keys: string | string[]) =>
      Object.fromEntries(
        [keys].flat().map((k) => [k, structuredClone(rows[k])]),
      ),
    set: async (values: Record<string, unknown>) => {
      Object.assign(rows, structuredClone(values))
    },
    remove: async (k: string) => {
      delete rows[k]
    },
  }
}
const databases = new Set<NotesDatabase>()
afterEach(async () => {
  for (const db of databases) await db.delete()
  databases.clear()
})
function worker(
  storage = { session: area(), local: area() },
  name: string = crypto.randomUUID(),
) {
  const db = new NotesDatabase(name)
  databases.add(db)
  const messages = vi.fn<typeof chrome.runtime.onMessage.addListener>()
  const activated = vi.fn<typeof chrome.tabs.onActivated.addListener>()
  const removed = vi.fn<typeof chrome.tabs.onRemoved.addListener>()
  const send = vi.fn().mockResolvedValue(true)
  const api = {
    runtime: { id: 'ext', onMessage: { addListener: messages } },
    storage,
    tabs: {
      onActivated: { addListener: activated },
      onRemoved: { addListener: removed },
      onReplaced: { addListener: vi.fn() },
      query: async () => [{ id: 1 }, { id: 2 }],
      sendMessage: send,
    },
  }
  listenForPanelSession(
    api as unknown as Parameters<typeof listenForPanelSession>[0],
    db,
    async (enabled) => {
      if (enabled)
        await db.settings.put({
          key: 'systemClipboardSession',
          value: 'session',
        })
      else await db.settings.delete('systemClipboardSession')
    },
    (action) => action(),
  )
  function command(
    id: number,
    command: PanelCommand,
    frameId = 0,
  ): Promise<PanelSnapshot> {
    return new Promise((resolve, reject) =>
      messages.mock.calls[0]![0](
        { type: PANEL_COMMAND, command },
        {
          id: 'ext',
          tab: { id },
          url: 'https://example.test',
          frameId,
        } as chrome.runtime.MessageSender,
        (reply) =>
          reply.ok ? resolve(reply.state) : reject(new Error('rejected')),
      ),
    )
  }
  return {
    db,
    storage,
    command,
    send,
    activate: activated.mock.calls[0]![0],
    remove: removed.mock.calls[0]![0],
  }
}
test('concurrent pinned patches merge, survive worker replacement and retain per-tab selections', async () => {
  const a = worker()
  const context = {
    ...defaultSelection,
    type: 'custom' as const,
    group: 'Private',
  }
  await a.command(1, { kind: 'context', context })
  await a.command(2, {
    kind: 'patch',
    pinned: false,
    patch: { width: 310, height: 420 },
  })
  await a.command(1, { kind: 'mode', mode: 'pinned' })
  const position = {
    ...initialPanel.position,
    side: 'left' as const,
    offsetX: 43,
  }
  await Promise.all([
    a.command(1, { kind: 'patch', pinned: true, patch: { position } }),
    a.command(2, {
      kind: 'patch',
      pinned: true,
      patch: { width: 450, visibility: 'open' },
    }),
    a.command(1, { kind: 'patch', pinned: true, patch: { height: 640 } }),
  ])
  const after = worker(a.storage, a.db.name)
  const read = { kind: 'read' } as const
  expect((await after.command(2, read)).panel).toEqual({
    position,
    width: 450,
    height: 640,
    visibility: 'open',
  })
  expect((await after.command(1, read)).tab.context).toEqual(context)
  expect((await after.command(2, read)).tab.context).toBeUndefined()
  await after.command(1, { kind: 'mode', mode: 'global' })
  await after.command(2, { kind: 'patch', pinned: true, patch: { width: 599 } })
  expect(await after.command(2, read)).toMatchObject({
    mode: 'global',
    panel: { width: 310, height: 420 },
  })
  await after.command(2, { kind: 'mode', mode: 'context' })
  expect(await after.command(1, read)).toMatchObject({
    mode: 'context',
    tab: { context },
    panel: { height: 640 },
  })
  expect(a.send).toHaveBeenCalledWith(2, PANEL_CHANGED, { frameId: 0 })
  after.activate({ tabId: 2, windowId: 1 })
  expect(after.send).toHaveBeenCalledWith(2, TAB_ACTIVATED, { frameId: 0 })
  after.remove(1, { windowId: 1, isWindowClosing: false })
  expect((await after.command(1, read)).tab).toEqual(initialPanel)
  await after.command(1, { kind: 'mode', mode: 'pinned' })
  expect(
    (await after.command(2, { kind: 'mode', mode: 'context' })).panel.height,
  ).toBeUndefined()
})
test('restores previous settings and rejects malformed writes and subframes', async () => {
  const w = worker()
  await w.storage.session.set({
    'panel.tab.2': { ...initialPanel, mode: 'global' },
  })
  await w.storage.local.set({ 'panel.pinned': { ...initialPanel, width: 490 } })
  expect(await w.command(2, { kind: 'read' })).toMatchObject({
    mode: 'pinned',
    panel: { width: 490 },
  })
  await expect(
    w.command(2, { kind: 'patch', pinned: true, patch: { width: -1 } }),
  ).rejects.toThrow()
  await expect(
    w.command(2, { kind: 'patch', pinned: true, patch: { height: Infinity } }),
  ).rejects.toThrow()
  await expect(
    w.command(2, { kind: 'mode', mode: 'context' }, 1),
  ).rejects.toThrow()
  expect((await w.command(2, { kind: 'read' })).panel.width).toBe(490)
})

test('migrates shared geometry once and reads defaults for tabs without saved state', async () => {
  const w = worker()
  expect(await w.command(1, { kind: 'read' })).toMatchObject({
    palette: 'blue',
    captureCopies: false,
  })
  await writePreferences(w.db, {
    ...defaults,
    palette: 'green',
    width: 425,
    side: 'left',
    defaultContext: 'domain',
    theme: 'dark',
  })
  expect(await w.command(1, { kind: 'read' })).toMatchObject({
    panel: { width: 425, position: { side: 'left' } },
    tab: { context: { type: 'domain' } },
    palette: 'green',
    theme: 'dark',
    captureCopies: false,
  })
  await w.storage.local.set({ 'panel.pinned': { ...initialPanel, width: 490 } })
  expect(await readShared(w.db)).toBeNull()
  await w.command(2, { kind: 'mode', mode: 'global' })
  expect(await readShared(w.db)).toEqual({ mode: 'global' })
})

test('the header copy toggle persists and notifies other tabs', async () => {
  const w = worker()
  expect(
    (await w.command(1, { kind: 'capture-copies', enabled: true }))
      .captureCopies,
  ).toBe(true)
  expect(w.send).toHaveBeenCalledWith(2, PANEL_CHANGED, { frameId: 0 })
  expect((await w.command(2, { kind: 'read' })).captureCopies).toBe(true)
  expect(
    (await w.command(2, { kind: 'capture-copies', enabled: false }))
      .captureCopies,
  ).toBe(false)
  expect((await w.command(1, { kind: 'read' })).captureCopies).toBe(false)
})

test('changing the default updates tabs with saved geometry and preserves explicit contexts', async () => {
  const w = worker()
  await writePreferences(w.db, { ...defaults, defaultContext: 'domain' })
  await w.command(1, { kind: 'patch', pinned: false, patch: { width: 400 } })
  await w.command(2, { kind: 'context', context: defaultSelection })
  await writePreferences(w.db, {
    ...defaults,
    defaultContext: 'custom',
    defaultGroup: 'Проект',
  })
  expect((await w.command(1, { kind: 'read' })).tab.context).toMatchObject({
    type: 'custom',
    group: 'Проект',
  })
  expect((await w.command(2, { kind: 'read' })).tab.context).toEqual(
    defaultSelection,
  )
})
