import { expect, test, vi } from 'vitest'
import { startExtensionCore } from '../src/infrastructure/browser/core'
import {
  REGISTER_DOCUMENT,
  REFRESH_REGISTRATION,
} from '../src/infrastructure/messaging/registration'

function setup(records = new Map<string, string>()) {
  const receive =
    vi.fn<
      (
        listener: Parameters<typeof chrome.runtime.onMessage.addListener>[0],
      ) => void
    >()
  const removed = vi.fn<typeof chrome.tabs.onRemoved.addListener>()
  const updated = vi.fn<typeof chrome.tabs.onUpdated.addListener>()
  const replaced = vi.fn<typeof chrome.tabs.onReplaced.addListener>()
  const set = vi.fn(async (value: Record<string, string>) => {
    for (const [key, document] of Object.entries(value))
      records.set(key, document)
  })
  const sendMessage = vi.fn().mockResolvedValue({ ok: true })
  const api = {
    runtime: { id: 'notes', onMessage: { addListener: receive } },
    storage: {
      session: { set, remove: async (key: string) => records.delete(key) },
    },
    tabs: {
      onRemoved: { addListener: removed },
      onUpdated: { addListener: updated },
      onReplaced: { addListener: replaced },
      sendMessage,
    },
  }
  startExtensionCore(api as unknown as Parameters<typeof startExtensionCore>[0])
  const sender = {
    id: 'notes',
    frameId: 0,
    documentId: 'first',
    url: 'https://example.com/',
    tab: { id: 8 },
  } as chrome.runtime.MessageSender
  function request(
    overrides = {},
    message: unknown = { type: REGISTER_DOCUMENT },
  ) {
    const reply = vi.fn()
    const pending = receive.mock.calls[0]![0](
      message,
      { ...sender, ...overrides },
      reply,
    )
    return { reply, pending }
  }
  return {
    request,
    records,
    set,
    sendMessage,
    removed: removed.mock.calls[0]![0],
    updated: updated.mock.calls[0]![0],
    replaced: replaced.mock.calls[0]![0],
  }
}

test('repeated registration, worker restart, navigation, replacement and close', async () => {
  const first = setup()
  expect(first.request().pending).toBe(true)
  first.request()
  await Promise.resolve()
  const restarted = setup(first.records)
  expect([...restarted.records]).toEqual([['tab:8', 'first']])
  restarted.updated(8, { status: 'loading' }, {} as chrome.tabs.Tab)
  expect(restarted.records.size).toBe(0)
  restarted.updated(8, { status: 'complete' }, {} as chrome.tabs.Tab)
  expect(restarted.sendMessage).toHaveBeenCalledWith(8, REFRESH_REGISTRATION, {
    frameId: 0,
  })
  const { reply } = restarted.request({ documentId: 'second' })
  await Promise.resolve()
  expect(reply).toHaveBeenCalledWith({ ok: true })
  expect(restarted.records.get('tab:8')).toBe('second')
  restarted.replaced(9, 8)
  restarted.request({ tab: { id: 9 } })
  expect([...restarted.records.keys()]).toEqual(['tab:9'])
  restarted.removed(9, { windowId: 1, isWindowClosing: false })
  expect(restarted.records.size).toBe(0)
})

test('ignores unrelated messages and rejects invalid senders', () => {
  const core = setup()
  expect(core.request({}, null).reply).not.toHaveBeenCalled()
  for (const invalid of [
    { frameId: 1 },
    { id: 'other' },
    { url: 'chrome://settings' },
    { documentId: undefined },
    { tab: undefined },
  ]) {
    expect(core.request(invalid).reply).toHaveBeenCalledWith({
      ok: false,
      error: 'invalid-sender',
    })
  }
  expect(core.set).not.toHaveBeenCalled()
})

test('reports storage failure to the sending document', async () => {
  const core = setup()
  core.set.mockRejectedValueOnce(new Error('quota'))
  const { reply } = core.request()
  await vi.waitFor(() =>
    expect(reply).toHaveBeenCalledWith({ ok: false, error: 'storage-failure' }),
  )
})
