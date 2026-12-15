import {
  NOTES_PORT,
  type Command,
  type CopyCaptureState,
  type Event,
} from '@infrastructure/messaging/workspace-protocol'
import { palettes, type Palette } from '@entities/settings/palettes'
import type { Note } from '@entities/note'

export function connectWorkspace(
  notify: (event: Exclude<Event, { type: 'reply' }>) => void,
  notifyCaptureCopies: (state: CopyCaptureState) => void,
) {
  const token = location.hash.slice(1)
  let port: MessagePort | undefined,
    seq = 0
  const pending = new Map<
    number,
    { resolve: (value: Note[]) => void; reject: (error: Error) => void }
  >()
  function rejectPending() {
    for (const item of pending.values())
      item.reject(new Error('Сессия закрыта'))
    pending.clear()
  }
  function receive(event: MessageEvent) {
    if (
      port ||
      !token ||
      event.source !== window.parent ||
      event.data?.type !== NOTES_PORT ||
      event.data.token !== token ||
      !event.ports[0]
    )
      return
    port = event.ports[0]
    port.onmessage = ({
      data,
    }: {
      data: Event | CopyCaptureState | { type: 'palette'; palette: Palette }
    }) => {
      if (data.type === 'capture-copies') {
        notifyCaptureCopies(data)
        return
      }
      if (data.type === 'palette') {
        if (Object.hasOwn(palettes, data.palette))
          document.documentElement.style.setProperty(
            '--hue',
            String(palettes[data.palette].hue),
          )
        return
      }
      if (data.type === 'reply') {
        const wait = pending.get(data.seq)
        pending.delete(data.seq)
        if (data.error) wait?.reject(new Error(data.error))
        else wait?.resolve(data.notes ?? [])
      } else {
        if (data.type === 'session' && !data.unlocked) rejectPending()
        notify(data)
      }
    }
  }
  window.addEventListener('message', receive)
  const reconnect = () => port?.postMessage('connect')
  const timer = setInterval(() => {
    if (!document.hidden) reconnect()
  }, 2000)
  async function request(command: Command): Promise<Note[]> {
    if (!port) throw new Error('Панель не подключена')
    const id = ++seq
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      try {
        port!.postMessage(JSON.parse(JSON.stringify({ seq: id, command })))
      } catch (e) {
        pending.delete(id)
        reject(e)
      }
    })
  }
  function close() {
    clearInterval(timer)
    window.removeEventListener('message', receive)
    port?.close()
    rejectPending()
  }
  return {
    request,
    close,
    security: () => port?.postMessage('security'),
    setCaptureCopies: (enabled: boolean) =>
      port?.postMessage({ type: 'capture-copies', enabled }),
  }
}
