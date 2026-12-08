import type { Palette } from '../../entities/settings'
import type { ResolvedContext } from '../../entities/context'
import {
  NOTES_PORT,
  OPEN_SECURITY,
  type Event,
  type Request,
} from './workspace-protocol'

export function attachWorkspace(
  frame: HTMLIFrameElement,
  token: string,
  context: () => ResolvedContext,
  palette: () => Palette,
) {
  const { port1, port2 } = new MessageChannel()
  const origin = new URL(chrome.runtime.getURL('/')).origin
  let remote: chrome.runtime.Port | undefined
  let disposed = false
  function connect() {
    if (remote || disposed) return
    const port = chrome.runtime.connect({ name: NOTES_PORT })
    remote = port
    port.onMessage.addListener((event: Event) => port1.postMessage(event))
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError
      if (remote === port) {
        remote = undefined
        port1.postMessage({ type: 'session', unlocked: false })
      }
    })
  }
  port1.onmessage = ({ data }) => {
    if (data === 'security') {
      void chrome.runtime.sendMessage({ type: OPEN_SECURITY })
      return
    }
    if (data === 'connect') {
      connect()
      return
    }
    const request = data as Request
    if (remote) remote.postMessage(request)
    else
      port1.postMessage({
        type: 'reply',
        seq: request.seq,
        error: 'Хранилище заблокировано',
      })
  }
  frame.contentWindow?.postMessage({ type: NOTES_PORT, token }, origin, [port2])
  const refresh = () =>
    port1.postMessage({ type: 'context', context: context() })
  const refreshPalette = () =>
    port1.postMessage({ type: 'palette', palette: palette() })
  refreshPalette()
  refresh()
  connect()
  return {
    refreshPalette,
    refresh,
    activate: () => port1.postMessage({ type: 'activated' }),
    close: () => {
      disposed = true
      remote?.disconnect()
      port1.close()
    },
  }
}
export function workspaceAddress() {
  const token = crypto.randomUUID()
  return { token, url: chrome.runtime.getURL('workspace.html') + '#' + token }
}
