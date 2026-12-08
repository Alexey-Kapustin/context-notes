import { palettes } from '../../entities/settings/palettes'
import { defaults, type Preferences } from '../../entities/settings'
import {
  migratePanel,
  PANEL_SETTINGS_LOCK,
  readPreferences,
  writePreferences,
} from '../../infrastructure/database/settings'
import { PREFERENCES_CHANGED } from '../../infrastructure/messaging/panel-sync'
import { watchTheme } from '../../infrastructure/browser/theme'
import { createApp, h, ref, watch } from 'vue'
import { NotesDatabase } from '../../infrastructure/database/schema'
import { FLUSH_OPEN_NOTES } from '../../infrastructure/messaging/workspace-protocol'
import { serveWorkspaces } from '../../infrastructure/messaging/workspace-owner'
import { Vault, type VaultState } from '../../infrastructure/crypto/vault'
import { listenForLock } from '../../infrastructure/browser/security'
import SecurityPage from '../../pages/security/SecurityPage.vue'
import '../../app/styles/index.css'

const preferences = ref(defaults)
watch(
  () => preferences.value.palette,
  (key) =>
    document.documentElement.style.setProperty(
      '--hue',
      String(palettes[key].hue),
    ),
  { immediate: true },
)
const theme = watchTheme(
  () => preferences.value.theme,
  (value) => {
    document.documentElement.dataset.theme = value
  },
)
watch(() => preferences.value.theme, theme.refresh)

const state = ref<VaultState | 'waiting' | 'error'>('waiting')
const error = ref('')
const formVersion = ref(0)
let configured = false
const db = new NotesDatabase()
const vault = new Vault(db, (next) => {
  const wasUnlocked = state.value === 'unlocked'
  if (next === 'unlocked') configured = true
  state.value = next === 'locked' && !configured ? 'new' : next
  formVersion.value++
  if (!wasUnlocked || next !== 'unlocked') owner.changed()
})
const owner = serveWorkspaces(vault, () => state.value === 'unlocked')
function applyPreferences(next: Preferences) {
  preferences.value = next
  vault.setAutoLock(next.idleMinutes)
}
function notifyPreferences() {
  void chrome.runtime.sendMessage(PREFERENCES_CHANGED).catch(console.warn)
}
async function savePreferences(next: Preferences) {
  await writePreferences(db, next)
  applyPreferences(next)
  notifyPreferences()
}
async function flushNotes() {
  await owner.flush()
  if (!(await chrome.runtime.sendMessage(FLUSH_OPEN_NOTES)))
    throw new Error('Не удалось сохранить открытые заметки.')
}
async function exportBackup() {
  await flushNotes()
  return vault.exportBackup()
}
async function importBackup(archive: string, password: string) {
  await flushNotes()
  const result = await navigator.locks.request(
    PANEL_SETTINGS_LOCK,
    async () => {
      const imported = await vault.importBackup(archive, password)
      applyPreferences(await readPreferences(db))
      return imported
    },
  )
  notifyPreferences()
  owner.refresh()
  return result
}
createApp({
  render: () =>
    h(SecurityPage, {
      state: state.value,
      formVersion: formVersion.value,
      error: error.value,
      preferences: preferences.value,
      savePreferences,
      exportBackup,
      importBackup,
      create: (p: string) => vault.create(p),
      unlock: (p: string) => vault.unlock(p),
      change: (old: string, p: string) => vault.changePassword(old, p),
      lock: () => {
        void owner.lock().catch(console.warn)
      },
    }),
}).mount('#app')

void navigator.locks
  .request('context-notes/vault-owner', async () => {
    await migratePanel(db)
    applyPreferences(await readPreferences(db))
    configured = await vault.configured()
    state.value = configured ? 'locked' : 'new'
    owner.start()
    listenForLock(owner.lock)
    const activity = (event: Event) => {
      if (event.isTrusted) vault.touch()
    }
    window.addEventListener('keydown', activity)
    window.addEventListener('pointerdown', activity)
    window.addEventListener('focus', () => vault.checkExpiry())
    document.addEventListener('visibilitychange', () => vault.checkExpiry())
    await new Promise<void>((resolve) =>
      window.addEventListener(
        'pagehide',
        () => {
          theme.stop()
          vault.lock()
          db.close()
          resolve()
        },
        { once: true },
      ),
    )
  })
  .catch(() => {
    state.value = 'error'
    error.value = 'Не удалось открыть хранилище.'
  })
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})
