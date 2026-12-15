import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { defaultSelection, resolveContext } from '@entities/context'
import { initialPanel } from '@entities/panel'
import { defaults } from '@entities/settings'
import { clipboardChanges } from '@infrastructure/browser/clipboard'
import { readClipboardSession } from '@infrastructure/browser/system-clipboard'
import { documentText } from '@features/edit-note/document'
import { NotesDatabase } from '@infrastructure/database/schema'
import { writePreferences } from '@infrastructure/database/settings'
import {
  CLIPBOARD_DOCUMENT,
  CLIPBOARD_SAMPLE,
  CLIPBOARD_TAB_URL,
  START_CLIPBOARD_CAPTURE,
} from '@infrastructure/messaging/copy-capture'
import { PANEL_COMMAND } from '@infrastructure/messaging/panel-sync'
import { attachWorkspace } from '@infrastructure/messaging/workspace-frame'
import type { CopyCaptureState } from '@infrastructure/messaging/workspace-protocol'

test('system clipboard samples are saved in the selected tab context while capture is enabled', async () => {
  const messages = vi.fn<typeof chrome.runtime.onMessage.addListener>()
  const removed = vi.fn<typeof chrome.permissions.onRemoved.addListener>()
  const ignoredEvent = { addListener: vi.fn() }
  const getURL = (path: string) => 'chrome-extension://notes/' + path
  let documentOpen = false
  let permission = true
  let tabId = 8
  const query = vi.fn(async () => [{ id: tabId }])
  const send = vi.fn(async (id: number, message: string) => {
    if (message !== CLIPBOARD_TAB_URL) return true
    if (id === 8) return 'https://example.test/article'
    if (id === 9) return 'https://other.test/topic'
    throw new Error('No receiving end')
  })
  const start = vi.fn(async () => true)
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'notes',
      getURL,
      getContexts: async () => (documentOpen ? [{}] : []),
      sendMessage: start,
      onMessage: { addListener: messages },
      onInstalled: ignoredEvent,
      onStartup: ignoredEvent,
      onConnect: ignoredEvent,
    },
    permissions: {
      contains: async () => permission,
      onRemoved: { addListener: removed },
    },
    offscreen: {
      createDocument: async () => {
        documentOpen = true
      },
      closeDocument: async () => {
        documentOpen = false
      },
    },
    storage: {
      local: { get: async () => ({}) },
      session: {
        get: async () => ({
          'panel.tab.8': {
            ...initialPanel,
            context: { ...defaultSelection, type: 'domain' },
          },
        }),
      },
    },
    tabs: {
      query,
      sendMessage: send,
      onActivated: ignoredEvent,
      onRemoved: ignoredEvent,
      onReplaced: ignoredEvent,
      onUpdated: ignoredEvent,
    },
    commands: { onCommand: ignoredEvent },
  })
  vi.stubGlobal('navigator', {
    locks: { request: (_name: string, action: () => unknown) => action() },
  })
  const db = new NotesDatabase()
  try {
    await import('../src/entrypoints/background')
    const handle = messages.mock.calls.at(-1)![0]
    const panel = messages.mock.calls[1]![0]
    const content = 'Две строки\nс отступом'
    function copy(session: string, url = getURL(CLIPBOARD_DOCUMENT)) {
      return new Promise((resolve) => {
        const pending: unknown = handle(
          { type: CLIPBOARD_SAMPLE, session, content },
          { id: 'notes', url },
          resolve,
        )
        if (pending !== true) resolve(undefined)
      })
    }
    function toggle(enabled: boolean) {
      return new Promise((resolve) => {
        panel(
          { type: PANEL_COMMAND, command: { kind: 'capture-copies', enabled } },
          {
            id: 'notes',
            frameId: 0,
            tab: { id: 8 } as chrome.tabs.Tab,
            url: 'https://example.test/article',
          },
          resolve,
        )
      })
    }

    await writePreferences(db, { ...defaults, captureCopies: true })
    await copy('old')
    expect(await db.openNotes.count()).toBe(0)
    expect(await toggle(true)).toMatchObject({
      ok: true,
      state: { captureCopies: true },
    })
    const session = (await readClipboardSession(db))!
    expect(start).toHaveBeenCalledWith({
      type: START_CLIPBOARD_CAPTURE,
      session,
    })
    expect(await copy(session, 'https://example.test')).toBeUndefined()
    expect(await copy(session)).toBe(true)
    expect(query).toHaveBeenCalledWith({
      active: true,
      lastFocusedWindow: true,
    })
    expect(send).toHaveBeenCalledWith(8, CLIPBOARD_TAB_URL, { frameId: 0 })
    const [note] = await db.openNotes.toArray()
    expect(note?.contextId).toBe('domain:example.test')
    expect(documentText(note!.content, '\n')).toBe(content)
    tabId = 9
    await copy(session)
    expect(
      await db.openNotes
        .where('contextId')
        .equals('page:https://other.test/topic')
        .count(),
    ).toBe(1)
    tabId = 10
    await copy(session)
    expect(await db.openNotes.count()).toBe(2)
    expect(await toggle(false)).toMatchObject({
      ok: true,
      state: { captureCopies: false },
    })
    expect(documentOpen).toBe(false)
    await copy(session)
    expect(await db.openNotes.count()).toBe(2)
    await toggle(true)
    const renewed = (await readClipboardSession(db))!
    tabId = 8
    permission = false
    removed.mock.calls[0]![0]({ permissions: ['clipboardRead'] })
    await vi.waitFor(() => expect(documentOpen).toBe(false))
    await copy(renewed)
    expect(await db.openNotes.count()).toBe(2)
  } finally {
    db.close()
    vi.unstubAllGlobals()
  }
})

test('clipboard polling baselines the first read and emits only changed nonempty text', () => {
  const sample = clipboardChanges()
  expect(sample(undefined)).toBeUndefined()
  expect(sample('Old')).toBeUndefined()
  expect(sample('Old')).toBeUndefined()
  expect(sample('New\ntext')).toBe('New\ntext')
  expect(sample(undefined)).toBeUndefined()
  expect(sample('New\ntext')).toBeUndefined()
  expect(sample('   ')).toBeUndefined()
  expect(sample('New\ntext')).toBe('New\ntext')
})

test('the notes frame receives and updates the panel copy preference', async () => {
  const forward = vi.fn()
  vi.stubGlobal('chrome', {
    runtime: {
      getURL: () => 'chrome-extension://notes/',
      connect: () => ({
        onMessage: { addListener: vi.fn() },
        onDisconnect: { addListener: vi.fn() },
        postMessage: forward,
        disconnect: vi.fn(),
      }),
    },
  })
  const states: CopyCaptureState[] = []
  let workspacePort: MessagePort | undefined
  const frame = {
    contentWindow: {
      postMessage(_message: unknown, _origin: string, [port]: MessagePort[]) {
        workspacePort = port
        if (port)
          port.onmessage = ({ data }) => {
            if (data.type === 'capture-copies') states.push(data)
          }
      },
    },
  } as unknown as HTMLIFrameElement
  let enabled = false
  const bridge = attachWorkspace(
    frame,
    'token',
    () => resolveContext('https://example.test/'),
    () => 'blue',
    false,
    {
      enabled: () => enabled,
      setEnabled: async (value) => {
        enabled = value
      },
    },
  )
  try {
    await vi.waitFor(() =>
      expect(states.at(-1)).toMatchObject({ enabled: false, saving: false }),
    )
    workspacePort!.postMessage({ type: 'capture-copies', enabled: true })
    await vi.waitFor(() =>
      expect(states.at(-1)).toMatchObject({ enabled: true, saving: false }),
    )
    expect(forward).not.toHaveBeenCalled()
  } finally {
    bridge.close()
    workspacePort?.close()
    vi.unstubAllGlobals()
  }
})
