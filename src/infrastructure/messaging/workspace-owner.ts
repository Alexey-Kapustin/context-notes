import type { Vault } from '@infrastructure/crypto/vault'
import { NoteWriter } from '@features/edit-note/autosave'
import type { ResolvedContext } from '@entities/context'
import { NoteRepositoryError, notePatchSchema, type Note } from '@entities/note'
import {
  NOTES_PORT,
  type Event,
  type Request,
} from '@infrastructure/messaging/workspace-protocol'

export function serveWorkspaces(
  vault: Pick<Vault, 'notes' | 'touch' | 'lock'>,
  isUnlocked: () => boolean,
  portName = NOTES_PORT,
) {
  const clients = new Set<{
    state: () => void
    flush: () => Promise<void>
    refresh: () => void
  }>()
  const flush = async () => {
    await Promise.all([...clients].map((client) => client.flush()))
  }
  async function lock() {
    try {
      await flush()
    } finally {
      vault.lock()
    }
  }
  function listen(port: chrome.runtime.Port) {
    const sender = port.sender
    if (
      port.name !== portName ||
      sender?.id !== chrome.runtime.id ||
      sender.frameId !== 0 ||
      sender.tab?.id === undefined ||
      !/^https?:\/\//.test(sender.url ?? '')
    )
      return
    const writers = new Map<string, NoteWriter>()
    let connected = true
    const send = (event: Event) => {
      if (connected) port.postMessage(event)
    }
    function clear() {
      for (const writer of writers.values()) writer.dispose()
      writers.clear()
    }
    let generation = 0
    let queue = Promise.resolve()
    const flushWriters = () =>
      Promise.all([...writers.values()].map((writer) => writer.flush()))
    const client = {
      refresh: () => send({ type: 'activated' }),
      state: () => {
        generation++
        clear()
        send({ type: 'session', unlocked: isUnlocked() })
      },
      flush: async () => {
        await queue
        await flushWriters()
      },
    }
    clients.add(client)
    function remember(note: Note, context: ResolvedContext) {
      let lastId = note.id
      const writer: NoteWriter = new NoteWriter(
        note,
        async (id, patch, version) => {
          try {
            return await vault.notes.update(id, patch, version)
          } catch (error) {
            if (!(error instanceof NoteRepositoryError)) throw error
            const draft = { ...writer.note, ...patch }
            return vault.notes.create(context, {
              title: (draft.title || 'Без названия') + ' (копия)',
              content: draft.content,
              tags: draft.tags,
              isFavorite: draft.isFavorite,
            })
          }
        },
        (status, saved, error) => {
          const copyTitle = saved.id !== lastId ? saved.title : undefined
          lastId = saved.id
          send({
            type: 'save',
            handle: note.id,
            status,
            updatedAt: saved.updatedAt,
            copyTitle,
            error,
          })
        },
      )
      writers.get(note.id)?.dispose()
      writers.set(note.id, writer)
    }
    async function handle({ seq, command }: Request) {
      const ticket = generation
      let notes: Note[] | undefined
      if (!isUnlocked()) throw new Error('Хранилище заблокировано')
      if (command.op === 'list' || command.op === 'create') {
        await flushWriters()
        notes =
          command.op === 'list'
            ? await vault.notes.getByContext(command.context.id)
            : [await vault.notes.create(command.context)]
        if (ticket !== generation || !connected) return
        if (command.op === 'list') clear()
        for (const note of notes) remember(note, command.context)
      } else if (command.op === 'lock') {
        return
      } else {
        const writer = writers.get(command.id)
        if (!writer) throw new Error('Заметка уже закрыта')
        if (command.op === 'edit') {
          vault.touch()
          writer.edit(notePatchSchema.parse(command.patch))
        } else if (command.op === 'flush') await writer.flush()
        else {
          await writer.flush()
          await vault.notes.delete(writer.note.id)
          writer.dispose()
          writers.delete(command.id)
        }
      }
      if (ticket === generation) send({ type: 'reply', seq, notes })
    }
    port.onMessage.addListener((request: Request | 'keepalive') => {
      if (request === 'keepalive') return
      if (request.command.op === 'lock') {
        void lock().catch(console.warn)
        return
      }
      const ticket = generation
      queue = queue
        .then(() => {
          if (ticket === generation) return handle(request)
        })
        .catch((error) =>
          send({
            type: 'reply',
            seq: request.seq,
            error: error instanceof Error ? error.message : 'Ошибка хранилища',
          }),
        )
    })
    port.onDisconnect.addListener(() => {
      connected = false
      void client
        .flush()
        .catch(console.warn)
        .finally(() => {
          clear()
          clients.delete(client)
        })
    })
    client.state()
  }
  return {
    start: () => chrome.runtime.onConnect.addListener(listen),
    changed: () => {
      for (const client of clients) client.state()
    },
    lock,
    flush,
    refresh: () => {
      for (const client of clients) client.refresh()
    },
  }
}
