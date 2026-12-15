import type { Palette } from '@entities/settings'
import type { ResolvedContext } from '@entities/context'
import {
  NOTES_PORT,
  OPEN_SECURITY,
  OPEN_NOTES_PORT,
  type Event,
  type Request,
} from '@infrastructure/messaging/workspace-protocol'

export function attachWorkspace(
  frame: HTMLIFrameElement,
  token: string,
  context: () => ResolvedContext,
  palette: () => Palette,
  encrypted: boolean,
) {
  const { port1, port2 } = new MessageChannel()
  const origin = new URL(chrome.runtime.getURL('/')).origin
  let remote: chrome.runtime.Port | undefined
  let disposed = false
  let acknowledged = false
  function connect() {
    if (remote || disposed) return
    acknowledged = false
    const port = chrome.runtime.connect({
      name: encrypted ? NOTES_PORT : OPEN_NOTES_PORT,
    })
    remote = port
    port.onMessage.addListener((event: Event) => {
      if (remote !== port) return
      acknowledged = true
      port1.postMessage(event)
    })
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
      if (remote && !acknowledged) {
        remote.disconnect()
        remote = undefined
      }
      if (remote && !encrypted) remote.postMessage('keepalive')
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
export function workspaceAddress(encrypted: boolean) {
  const token = crypto.randomUUID()
  return {
    token,
    url:
      chrome.runtime.getURL('workspace.html') +
      (encrypted ? '?encrypted' : '') +
      '#' +
      token,
  }
}
