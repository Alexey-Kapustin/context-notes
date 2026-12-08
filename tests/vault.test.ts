import 'fake-indexeddb/auto'
import { OpenNoteRepository } from '../src/infrastructure/database/open-notes'
import { createNotesService } from '../src/features/manage-notes'
import { afterEach, test, expect, vi } from 'vitest'
import { NotesDatabase } from '../src/infrastructure/database'
import { Vault, type VaultState } from '../src/infrastructure/crypto/vault'
import { resolveContext } from '../src/entities/context'
import { defaults } from '../src/entities/settings'
import { initialPanel } from '../src/entities/panel'
import {
  readPreferences,
  writePreferences,
  readShared,
  writeShared,
} from '../src/infrastructure/database/settings'
import { MIN_ITERATIONS } from '../src/infrastructure/crypto/password'

const instances: { db: NotesDatabase; vault: Vault }[] = []
function setup(timeout?: number) {
  const db = new NotesDatabase('test-' + crypto.randomUUID())
  const status = vi.fn<(state: VaultState) => void>()
  const vault = new Vault(db, status, timeout)
  instances.push({ vault, db })
  return { vault, db, status }
}
afterEach(async () => {
  for (const { db, vault } of instances.splice(0)) {
    vault.lock()
    await db.delete()
  }
  vi.restoreAllMocks()
})
const context = resolveContext('https://private.example/a')

test('create, authenticated CRUD, manual lock and unlock after session loss', async () => {
  const { vault, db } = setup()
  expect(await vault.configured()).toBe(false)
  await vault.create('  password  ')
  const row = await db.cryptoMetadata.get('vault')
  expect(row?.iterations).toBeGreaterThanOrEqual(MIN_ITERATIONS)
  expect(row?.salt.byteLength).toBe(16)
  expect(Object.keys(row!).sort()).toEqual([
    'encryptionVersion',
    'iterations',
    'kdfAlgorithm',
    'key',
    'salt',
    'verification',
  ])
  const note = await vault.notes.create(context, { content: 'secret' })
  const edited = await vault.notes.update(note.id, { title: 'updated' })
  expect(await vault.notes.getById(note.id)).toEqual(edited)
  vault.lock()
  await expect(vault.notes.getById(note.id)).rejects.toThrow('Разблокируйте')
  const restarted = new Vault(db)
  try {
    await expect(restarted.unlock('password')).rejects.toThrow('Неверный')
    await restarted.unlock('  password  ')
    expect(await restarted.notes.getByContext(context.id)).toEqual([edited])
    await restarted.notes.delete(note.id)
  } finally {
    restarted.lock()
  }
})
test('password change replaces salt and every envelope and revokes the old password', async () => {
  const { vault, db } = setup()
  await vault.create('first')
  const note = await vault.notes.create(context)
  const before = await db.notes.get(note.id),
    owner = (await db.contexts.toArray())[0]!
  const old = await db.cryptoMetadata.get('vault')
  await expect(vault.changePassword('mistake', 'second')).rejects.toThrow(
    'Неверный',
  )
  await vault.changePassword('first', 'second')
  expect((await db.cryptoMetadata.get('vault'))!.salt).not.toEqual(old!.salt)
  expect(
    new Uint8Array((await db.contexts.get(owner.id))!.ciphertext),
  ).not.toEqual(new Uint8Array(owner.ciphertext))
  expect((await db.notes.get(note.id))!.iv).not.toEqual(before!.iv)
  await expect(vault.unlock('first')).rejects.toThrow('Неверный')
  await vault.unlock('second')
  expect(await vault.notes.getById(note.id)).toEqual(note)
}, 15000)
test('a damaged note rolls back already rotated contexts and preserves the old credentials', async () => {
  const { vault, db } = setup()
  await vault.create('first')
  const note = await vault.notes.create(context)
  const old = await db.cryptoMetadata.get('vault'),
    owners = await db.contexts.toArray()
  await db.notes.update(note.id, { ciphertext: new ArrayBuffer(16) })
  await expect(vault.changePassword('first', 'second')).rejects.toThrow()
  expect(await db.contexts.toArray()).toEqual(owners)
  expect(await db.cryptoMetadata.get('vault')).toEqual(old)
  vault.lock()
  await vault.unlock('first')
}, 15000)
test('lock during derivation cancels unlock and expiry is enforced even before the timer fires', async () => {
  const { vault, status } = setup(5000)
  await vault.create('pass')
  const login = vault.unlock('pass')
  vault.lock()
  await expect(login).rejects.toThrow()
  await expect(vault.notes.getById('a')).rejects.toThrow('Разблокируйте')
  await vault.unlock('pass')
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5001)
  await expect(vault.notes.getById('a')).rejects.toThrow('Разблокируйте')
  expect(status).toHaveBeenLastCalledWith('locked')
})
test('malformed KDF parameters and an unsupported version fail closed', async () => {
  const { vault, db } = setup()
  await vault.create('first')
  await db.cryptoMetadata.update('vault', { iterations: 1 })
  await expect(vault.unlock('first')).rejects.toThrow('параметры')
  await db.cryptoMetadata.update('vault', { encryptionVersion: 99 })
  await expect(vault.unlock('first')).rejects.toThrow('не поддерживается')
})

test('inactivity locks the live session without another API call', async () => {
  const { vault, status } = setup(40)
  await vault.create('pass')
  await vi.waitFor(() => expect(status).toHaveBeenLastCalledWith('locked'))
  await expect(vault.notes.getByContext(context.id)).rejects.toThrow(
    'Разблокируйте',
  )
})

test('encrypted backup restores notes, contexts and settings, with atomic conflict handling', async () => {
  const { vault, db } = setup()
  const fresh = setup()
  const existing = setup()
  const password = 'archive password'
  await vault.create(password)
  const note = await vault.notes.create(context, { title: 'Private title' })
  const panel = {
    mode: 'pinned' as const,
    panel: {
      width: 460,
      position: initialPanel.position,
      visibility: 'open' as const,
    },
  }
  await writePreferences(db, { ...defaults, theme: 'dark', idleMinutes: 2 })
  await writeShared(db, panel)
  const data = await vault.exportBackup()
  expect(data).not.toContain('Private title')
  expect(data).not.toContain('private.example')
  expect(data).not.toContain(password)

  const parsed = JSON.parse(data)
  await expect(
    fresh.vault.importBackup(
      JSON.stringify({ ...parsed, version: 2 }),
      password,
    ),
  ).rejects.toThrow('версия')
  await expect(
    fresh.vault.importBackup(data, 'wrong password'),
  ).rejects.toThrow('Неверный')
  const ciphertext = parsed.payload.ciphertext
  const wrong = {
    ...parsed,
    payload: {
      ...parsed.payload,
      ciphertext: (ciphertext[0] === 'A' ? 'B' : 'A') + ciphertext.slice(1),
    },
  }
  await expect(
    fresh.vault.importBackup(JSON.stringify(wrong), password),
  ).rejects.toThrow()
  expect(await fresh.vault.configured()).toBe(false)
  expect(await fresh.db.contexts.count()).toBe(0)

  expect(await fresh.vault.importBackup(data, password)).toEqual({
    added: 1,
    skipped: 0,
  })
  expect(await fresh.vault.notes.getByContext(context.id)).toEqual([note])
  expect(await readPreferences(fresh.db)).toMatchObject({
    theme: 'dark',
    idleMinutes: 2,
  })
  expect(await readShared(fresh.db)).toEqual(panel)
  fresh.vault.lock()
  await fresh.vault.unlock(password)

  await existing.vault.create('local password')
  expect(await existing.vault.importBackup(data, password)).toEqual({
    added: 1,
    skipped: 0,
  })
  expect(await existing.vault.importBackup(data, password)).toEqual({
    added: 0,
    skipped: 1,
  })
  existing.vault.lock()
  await existing.vault.unlock('local password')
  await existing.vault.notes.update(note.id, { title: 'Local edit' })
  await writePreferences(existing.db, { ...defaults, theme: 'light' })

  const newContext = resolveContext('https://new.example/')
  await vault.notes.create(newContext)
  const conflicting = await vault.exportBackup()
  await expect(
    existing.vault.importBackup(conflicting, password),
  ).rejects.toThrow('Конфликт')
  expect(await existing.vault.notes.getById(note.id)).toMatchObject({
    title: 'Local edit',
  })
  expect(await existing.db.contexts.count()).toBe(1)
  expect(await readPreferences(existing.db)).toMatchObject({ theme: 'light' })
}, 20000)

test('a configured idle interval is applied to an already unlocked session', async () => {
  const { vault, status } = setup()
  await vault.create('pass')
  vault.setAutoLock(1)
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_001)
  vault.checkExpiry()
  expect(status).toHaveBeenLastCalledWith('locked')
})

test('open notes coexist with locked notes and keep their storage mode after restore', async () => {
  const { db, vault } = setup()
  const open = createNotesService(new OpenNoteRepository(db))
  const note = await open.create(context, { title: 'No password' })
  await vault.create('pass')
  const secret = await vault.notes.create(context, { title: 'Private' })
  expect(await vault.notes.getByContext(context.id)).toEqual([secret])
  const archive = await vault.exportBackup()
  expect(archive).not.toContain('No password')
  vault.lock()
  expect(await open.getByContext(context.id)).toEqual([note])
  const fresh = setup()
  expect(await fresh.vault.importBackup(archive, 'pass')).toEqual({
    added: 2,
    skipped: 0,
  })
  expect(await fresh.vault.notes.getByContext(context.id)).toEqual([secret])
  fresh.vault.lock()
  expect(await fresh.db.openNotes.toArray()).toEqual([note])
  await expect(fresh.vault.notes.getById(secret.id)).rejects.toThrow(
    'Разблокируйте',
  )
})
