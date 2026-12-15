import {
  PANEL_COMMAND,
  PANEL_CHANGED,
  TAB_ACTIVATED,
  type PanelCommand,
  type PanelSnapshot,
} from '@infrastructure/messaging/panel-sync'

export const OPEN_PANEL = 'context-notes/panel/open'
export const panelStorage = {
  async apply(command: PanelCommand): Promise<PanelSnapshot> {
    const reply = await chrome.runtime.sendMessage({
      type: PANEL_COMMAND,
      command,
    })
    if (!reply?.ok)
      throw new Error(reply?.error || 'Не удалось получить настройки панели')
    return reply.state
  },
  watch(refresh: (activated: boolean) => void): void {
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (
        sender.id === chrome.runtime.id &&
        (message === PANEL_CHANGED || message === TAB_ACTIVATED)
      ) {
        reply(true)
        refresh(message === TAB_ACTIVATED)
      }
    })
  },
}

export async function openActivePanel(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined) throw new Error('Нет активной вкладки')
  await openPanel(tab.id)
}

export async function openPanel(id: number): Promise<void> {
  const result = await chrome.tabs.sendMessage(id, OPEN_PANEL, {
    frameId: 0,
  })
  if (!result?.ok) throw new Error('Панель недоступна')
}
