import type { NotesDatabase } from '@infrastructure/database/schema'
import {
  CLIPBOARD_DOCUMENT,
  CLIPBOARD_PERMISSION,
  START_CLIPBOARD_CAPTURE,
} from '@infrastructure/messaging/copy-capture'

// Keep device consent outside the preferences exported in backups.
const SESSION_KEY = 'systemClipboardSession'

export async function readClipboardSession(db: NotesDatabase) {
  const session = (await db.settings.get(SESSION_KEY))?.value
  return typeof session === 'string' ? session : undefined
}

export function systemClipboard(api: typeof chrome, db: NotesDatabase) {
  const url = api.runtime.getURL(CLIPBOARD_DOCUMENT)
  let pending = Promise.resolve()
  function enqueue(action: () => Promise<void>) {
    const result = pending.then(action)
    pending = result.catch(() => {})
    return result
  }

  async function hasDocument() {
    if (api.runtime.getContexts) {
      const contexts = await api.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [url],
      })
      return contexts.length > 0
    }
    const worker = self as unknown as {
      clients: { matchAll(): Promise<{ url: string }[]> }
    }
    const contexts = await worker.clients.matchAll()
    return contexts.some((context) => context.url === url)
  }

  async function stop() {
    await db.settings.delete(SESSION_KEY)
    if (api.offscreen && (await hasDocument()))
      await api.offscreen.closeDocument()
  }

  async function start(session: string) {
    try {
      if (!(await hasDocument())) {
        await api.offscreen.createDocument({
          url: CLIPBOARD_DOCUMENT,
          reasons: ['CLIPBOARD'],
          justification:
            'Создавать заметки из системного буфера по запросу пользователя.',
        })
      }
      const started = await api.runtime.sendMessage({
        type: START_CLIPBOARD_CAPTURE,
        session,
      })
      if (started !== true)
        throw new Error('Не удалось запустить чтение буфера обмена.')
    } catch (error) {
      await stop()
      throw error
    }
  }

  return {
    url,
    restore: () =>
      enqueue(async () => {
        const session = await readClipboardSession(db)
        if (!session) return
        if (
          !api.offscreen ||
          !(await api.permissions.contains(CLIPBOARD_PERMISSION))
        ) {
          await stop()
          return
        }
        await start(session)
      }),
    setEnabled: (enabled: boolean) =>
      enqueue(async () => {
        if (!enabled) return stop()
        if (!api.offscreen)
          throw new Error(
            'Фоновое чтение буфера недоступно в этой версии Chrome.',
          )
        if (!(await api.permissions.contains(CLIPBOARD_PERMISSION)))
          throw new Error('Chrome не разрешил чтение буфера обмена.')

        const session = (await readClipboardSession(db)) ?? crypto.randomUUID()
        await db.settings.put({ key: SESSION_KEY, value: session })
        await start(session)
      }),
  }
}
