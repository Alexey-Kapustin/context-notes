import { openActivePanel, openPanel } from '../../infrastructure/browser/panel'
import { PREFERENCES_CHANGED } from '../../infrastructure/messaging/panel-sync'
import { OPEN_SECURITY } from '../../infrastructure/messaging/workspace-protocol'
import { NotesDatabase } from '../../infrastructure/database/schema'
import { startExtensionCore } from '../../infrastructure/browser/core'

import { listenForPanelSession } from '../../infrastructure/browser/panel-session'

startExtensionCore(chrome)

const db = new NotesDatabase()
const panel = listenForPanelSession(chrome, db)

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-panel') {
    void (tab?.id === undefined ? openActivePanel() : openPanel(tab.id)).catch(
      () => {},
    )
  }
  if (command === 'open-settings') {
    void chrome.runtime.openOptionsPage().catch(console.warn)
  }
})

chrome.runtime.onInstalled.addListener(() => {
  const initial = new NotesDatabase()
  void initial
    .open()
    .catch((error: unknown) =>
      console.error('Context Notes: ошибка открытия базы', error),
    )
    .finally(() => initial.close())
})

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    message === PREFERENCES_CHANGED &&
    sender.id === chrome.runtime.id &&
    sender.url === chrome.runtime.getURL('security.html')
  ) {
    void panel.broadcast().then(
      () => reply(true),
      () => reply(false),
    )
    return true
  }
  if (
    message?.type === OPEN_SECURITY &&
    sender.id === chrome.runtime.id &&
    sender.frameId === 0 &&
    sender.tab
  ) {
    void chrome.runtime.openOptionsPage().then(
      () => reply(true),
      () => reply(false),
    )
    return true
  }
})
