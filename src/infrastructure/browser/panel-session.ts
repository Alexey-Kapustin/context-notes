import { panelDefaults, type Shared } from '@entities/settings'
import {
  geometry,
  isPanel,
  isTabPanel,
  type TabPanel,
  type Mode,
} from '@entities/panel'
import { isSelection } from '@entities/context'
import { readClipboardSession } from '@infrastructure/browser/system-clipboard'
import {
  PANEL_CHANGED,
  PANEL_COMMAND,
  TAB_ACTIVATED,
  type PanelCommand,
  type PanelSnapshot,
} from '@infrastructure/messaging/panel-sync'
import type { NotesDatabase } from '@infrastructure/database/schema'
import {
  migratePanel,
  PANEL_SETTINGS_LOCK,
  readPreferences,
  readShared,
  writeShared,
} from '@infrastructure/database/settings'

const tabKey = (id: number) => `panel.tab.${id}`
const modes: readonly Mode[] = ['pinned', 'global', 'context']

export function listenForPanelSession(
  api: Pick<typeof chrome, 'runtime' | 'tabs' | 'storage'>,
  db: NotesDatabase,
  setCaptureCopies: (enabled: boolean) => Promise<void>,
  run: <T>(action: () => Promise<T>) => Promise<T> = (action) =>
    navigator.locks.request(PANEL_SETTINGS_LOCK, action),
) {
  let pending: Promise<unknown> = Promise.resolve()
  function enqueue<T>(action: () => Promise<T>) {
    const result = pending.then(action)
    pending = result.catch(() => {})
    return result
  }
  function notify(id: number, type: string) {
    return api.tabs
      .sendMessage(id, type, { frameId: 0 })
      .catch((error: unknown) => {
        if (!(
          error instanceof Error &&
          /Receiving end does not exist|No tab with id|tab was closed|message port closed/i.test(
            error.message,
          )
        ))
          console.warn('Context Notes: сбой доставки настроек панели', error)
      })
  }
  async function broadcast(except?: number) {
    const tabs = await api.tabs.query({})
    await Promise.all(
      tabs
        .filter((t) => t.id !== undefined && t.id !== except && !t.discarded)
        .map((t) => notify(t.id!, PANEL_CHANGED)),
    )
  }
  async function apply(
    id: number,
    command: PanelCommand,
  ): Promise<PanelSnapshot> {
    const key = tabKey(id)
    await migratePanel(db, api.storage.local)
    const [[preferences, stored, clipboardSession], session] =
      await Promise.all([
        db.transaction('r', db.settings, () =>
          Promise.all([
            readPreferences(db),
            readShared(db),
            readClipboardSession(db),
          ]),
        ),
        api.storage.session.get(key),
      ])
    let shared: Shared | null = stored
    const { context: defaultContext, ...initialTab } =
      panelDefaults(preferences)
    let tab: TabPanel = isTabPanel(session[key]) ? session[key] : initialTab
    let changed = false
    let captureCopies = Boolean(clipboardSession)
    switch (command.kind) {
      case 'read':
        break
      case 'capture-copies':
        if (typeof command.enabled !== 'boolean')
          throw new Error('Недопустимая настройка копирования')
        await setCaptureCopies(command.enabled)
        captureCopies = command.enabled
        break
      case 'mode': {
        if (!modes.includes(command.mode)) throw new Error('Неизвестный режим')
        if (command.mode === 'pinned')
          shared = {
            mode: 'pinned',
            panel: shared?.mode === 'pinned' ? shared.panel : geometry(tab),
          }
        else {
          if (shared?.mode === 'pinned')
            tab = {
              ...geometry(shared.panel),
              mode: command.mode,
              ...(tab.context ? { context: tab.context } : {}),
            }
          else tab = { ...tab, mode: command.mode }
          await api.storage.session.set({ [key]: tab })
          shared = { mode: command.mode }
        }
        changed = true
        break
      }
      case 'context':
        if (!isSelection(command.context))
          throw new Error('Недопустимый контекст')
        tab = { ...tab, context: command.context }
        await api.storage.session.set({ [key]: tab })
        break
      case 'patch': {
        if (
          !command.patch ||
          typeof command.pinned !== 'boolean' ||
          Object.keys(command.patch).some(
            (k) => !['width', 'height', 'position', 'visibility'].includes(k),
          )
        )
          throw new Error('Недопустимые настройки')
        if (command.pinned && shared?.mode !== 'pinned') break
        const panel = {
          ...(command.pinned && shared?.mode === 'pinned'
            ? shared.panel
            : geometry(tab)),
          ...command.patch,
        }
        if (!isPanel(panel))
          throw new Error('Недопустимые размеры или положение')
        if (command.pinned) {
          shared = { mode: 'pinned', panel: geometry(panel) }
          changed = true
        } else {
          tab = { ...tab, ...geometry(panel) }
          await api.storage.session.set({ [key]: tab })
        }
        break
      }
      default:
        throw new Error('Неизвестная команда')
    }
    if (changed) await writeShared(db, shared)
    if (changed || command.kind === 'capture-copies') {
      void broadcast(id).catch((error) =>
        console.warn('Context Notes: сбой оповещения вкладок', error),
      )
    }
    return {
      captureCopies,
      tab: defaultContext ? { context: defaultContext, ...tab } : tab,
      palette: preferences.palette,
      theme: preferences.theme,
      mode: shared?.mode ?? tab.mode,
      panel: shared?.mode === 'pinned' ? shared.panel : geometry(tab),
    }
  }
  api.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== PANEL_COMMAND) return
    const id = sender.tab?.id
    if (
      id === undefined ||
      sender.id !== api.runtime.id ||
      sender.frameId !== 0 ||
      !/^https?:\/\//i.test(sender.url ?? '')
    ) {
      reply({ ok: false })
      return
    }
    void enqueue(() => run(() => apply(id, message.command))).then(
      (state) => reply({ ok: true, state }),
      (error: unknown) =>
        reply({
          ok: false,
          error: error instanceof Error ? error.message : undefined,
        }),
    )
    return true
  })
  api.tabs.onActivated.addListener(({ tabId }) => {
    void notify(tabId, TAB_ACTIVATED)
  })
  const remove = (id: number) => {
    void enqueue(() => api.storage.session.remove(tabKey(id))).catch(
      console.warn,
    )
  }
  api.tabs.onRemoved.addListener(remove)
  api.tabs.onReplaced.addListener((_added, removed) => remove(removed))
  return {
    broadcast,
    snapshot: (id: number) =>
      enqueue(() => run(() => apply(id, { kind: 'read' }))),
  }
}
