import { isPanel } from '../../entities/panel'
import {
  defaults,
  preferencesSchema,
  sharedSchema,
  type Preferences,
  type Shared,
} from '../../entities/settings'
import type { NotesDatabase } from './schema'

export async function readPreferences(db: NotesDatabase): Promise<Preferences> {
  const rows = await db.settings.bulkGet(Object.keys(defaults))
  return preferencesSchema.parse({
    ...defaults,
    ...Object.fromEntries(
      rows.flatMap((row) => (row ? [[row.key, row.value]] : [])),
    ),
  })
}

export async function writePreferences(db: NotesDatabase, values: Preferences) {
  const valid = preferencesSchema.parse(values)
  await db.settings.bulkPut(
    Object.entries(valid).map(([key, value]) => ({ key, value })),
  )
}

const SHARED = 'sharedPanel'
export const PANEL_SETTINGS_LOCK = 'context-notes/panel-settings'

export async function readShared(db: NotesDatabase): Promise<Shared | null> {
  const row = await db.settings.get(SHARED)
  return row
    ? sharedSchema.nullable().parse(JSON.parse(String(row.value)))
    : null
}

export async function writeShared(db: NotesDatabase, shared: Shared | null) {
  const valid = sharedSchema.nullable().parse(shared)
  await db.settings.put({ key: SHARED, value: JSON.stringify(valid) })
}

function legacyShared(values: Record<string, unknown>): Shared | null {
  const value = values['panel.shared']
  let panel = values['panel.pinned']
  if (value && typeof value === 'object' && 'mode' in value) {
    if (value.mode === 'context' || value.mode === 'global')
      return { mode: value.mode }
    if (value.mode === 'pinned' && 'panel' in value && isPanel(value.panel))
      panel = value.panel
  }
  if (!isPanel(panel)) return null
  const { width, position, visibility } = panel
  return { mode: 'pinned', panel: { width, position, visibility } }
}

export async function migratePanel(
  db: NotesDatabase,
  storage: Pick<chrome.storage.StorageArea, 'get'> = chrome.storage.local,
) {
  if (await db.settings.get(SHARED)) return
  const old = await storage.get(['panel.shared', 'panel.pinned'])
  await db.transaction('rw', db.settings, async () => {
    if (!(await db.settings.get(SHARED)))
      await writeShared(db, legacyShared(old))
  })
}
