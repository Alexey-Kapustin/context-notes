import { openActivePanel, openPanel } from '@infrastructure/browser/panel'
import { defaultSelection, resolveContext } from '@entities/context'
import { plainTextDocument } from '@features/edit-note/document'
import {
  CLIPBOARD_PERMISSION,
  CLIPBOARD_SAMPLE,
  CLIPBOARD_TAB_URL,
} from '@infrastructure/messaging/copy-capture'
import { PREFERENCES_CHANGED } from '@infrastructure/messaging/panel-sync'
import { createNotesService } from '@features/manage-notes'
import { OpenNoteRepository } from '@infrastructure/database/open-notes'
import { serveWorkspaces } from '@infrastructure/messaging/workspace-owner'
import {
  FLUSH_OPEN_NOTES,
  OPEN_NOTES_PORT,
  OPEN_SECURITY,
} from '@infrastructure/messaging/workspace-protocol'
import { NotesDatabase } from '@infrastructure/database/schema'
import { startExtensionCore } from '@infrastructure/browser/core'
import {
  readClipboardSession,
  systemClipboard,
} from '@infrastructure/browser/system-clipboard'

import { listenForPanelSession } from '@infrastructure/browser/panel-session'

startExtensionCore(chrome)

const db = new NotesDatabase()
const openNotes = createNotesService(new OpenNoteRepository(db))
const openOwner = serveWorkspaces(
  {
    notes: openNotes,
    touch() {},
    lock() {},
  },
  () => true,
  OPEN_NOTES_PORT,
)
openOwner.start()
const clipboard = systemClipboard(chrome, db)
const panel = listenForPanelSession(chrome, db, clipboard.setEnabled)

async function captureCopy(session: string, content: string) {
  if ((await readClipboardSession(db)) !== session) return
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  })
  if (tab?.id === undefined) return
  const url: unknown = await chrome.tabs
    .sendMessage(tab.id, CLIPBOARD_TAB_URL, { frameId: 0 })
    .catch(() => undefined)
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return

  const snapshot = await panel.snapshot(tab.id)
  const selection = snapshot.tab.context ?? defaultSelection
  const context = resolveContext(
    url,
    snapshot.mode === 'global' ? { ...selection, type: 'global' } : selection,
  )
  if (!(await chrome.permissions.contains(CLIPBOARD_PERMISSION))) return
  const saved = await db.transaction(
    'rw',
    db.settings,
    db.openContexts,
    db.openNotes,
    async () => {
      if ((await readClipboardSession(db)) !== session) return
      return openNotes.create(context, {
        title: 'Скопированный текст',
        content: JSON.stringify(plainTextDocument(content)),
      })
    },
  )
  if (saved) openOwner.refresh()
}

chrome.permissions.onRemoved.addListener(({ permissions }) => {
  if (permissions?.includes('clipboardRead'))
    void clipboard
      .setEnabled(false)
      .then(() => panel.broadcast())
      .catch(console.warn)
})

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
    message?.type === CLIPBOARD_SAMPLE &&
    sender.id === chrome.runtime.id &&
    sender.url === clipboard.url &&
    !sender.tab &&
    typeof message.session === 'string' &&
    typeof message.content === 'string' &&
    message.content.trim()
  ) {
    void captureCopy(message.session, message.content).then(
      () => reply(true),
      (error: unknown) => {
        console.warn('Context Notes: не удалось сохранить копирование', error)
        reply(false)
      },
    )
    return true
  }
  if (
    message === FLUSH_OPEN_NOTES &&
    sender.id === chrome.runtime.id &&
    sender.url === chrome.runtime.getURL('security.html')
  ) {
    void openOwner.flush().then(
      () => reply(true),
      () => reply(false),
    )
    return true
  }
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

function restoreClipboard() {
  void clipboard.restore().catch(console.warn)
}
chrome.runtime.onStartup.addListener(restoreClipboard)
restoreClipboard()
