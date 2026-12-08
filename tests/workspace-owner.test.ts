import { expect, test, vi } from 'vitest'
import { MemoryNoteRepository } from '../src/infrastructure/repositories/memory-note-repository'
import { createNotesService } from '../src/features/manage-notes'
import { resolveContext } from '../src/entities/context'
import { serveWorkspaces } from '../src/infrastructure/messaging/workspace-owner'
import {
  NOTES_PORT,
  type Event,
  type Command,
  type Request,
} from '../src/infrastructure/messaging/workspace-protocol'

test('two authorized tabs preserve conflicting drafts and flush queued edits before disconnect or lock', async () => {
  const subscribe =
    vi.fn<(handler: (port: chrome.runtime.Port) => void) => void>()
  vi.stubGlobal('chrome', {
    runtime: { id: 'test', onConnect: { addListener: subscribe } },
  })
  try {
    const notes = createNotesService(new MemoryNoteRepository())
    let unlocked = true
    const owner = serveWorkspaces(
      {
        notes,
        touch: () => {},
        lock: () => {
          unlocked = false
          owner.changed()
        },
      },
      () => unlocked,
    )
    owner.start()
    function connect(frameId: number) {
      const onMessage = vi.fn<(handler: (r: Request) => void) => void>()
      const onDisconnect = vi.fn<(handler: () => void) => void>()
      const events: Event[] = []
      subscribe.mock.calls[0]![0]({
        name: NOTES_PORT,
        sender: {
          id: 'test',
          frameId,
          tab: { id: 123 },
          url: 'https://example.test',
        },
        postMessage: (e: Event) => events.push(e),
        onMessage: { addListener: onMessage },
        onDisconnect: { addListener: onDisconnect },
      } as unknown as chrome.runtime.Port)
      let seq = 0
      function post(command: Command) {
        onMessage.mock.calls[0]![0]({ seq: ++seq, command })
        return seq
      }
      async function send(command: Command) {
        const id = post(command)
        await vi.waitFor(() =>
          expect(events).toContainEqual(
            expect.objectContaining({ seq: id, type: 'reply' }),
          ),
        )
      }
      return {
        events,
        send,
        post,
        close: () => onDisconnect.mock.calls[0]![0](),
      }
    }
    expect(connect(1).events).toEqual([])
    const a = connect(0),
      b = connect(0)
    const context = resolveContext('https://example.test/a')
    const note = await notes.create(context, { title: 'First' })
    await Promise.all([
      a.send({ op: 'list', context }),
      b.send({ op: 'list', context }),
    ])
    await a.send({ op: 'edit', id: note.id, patch: { content: 'version A' } })
    await a.send({ op: 'flush', id: note.id })
    b.post({ op: 'edit', id: note.id, patch: { content: 'version B' } })
    b.close()
    await owner.lock()
    expect(
      (await notes.getByContext(context.id)).map((n) => n.content).sort(),
    ).toEqual(['version A', 'version B'])
    expect(a.events.at(-1)).toEqual({ type: 'session', unlocked: false })
  } finally {
    vi.unstubAllGlobals()
  }
})
