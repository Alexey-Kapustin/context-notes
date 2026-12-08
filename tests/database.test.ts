import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, expect, test } from 'vitest'
import {
  NotesDatabase,
  DexieNoteRepository,
  DatabaseIntegrityError,
} from '../src/infrastructure/database'
import { RecordCipher } from '../src/infrastructure/database/record-cipher'
import { createNotesService } from '../src/features/manage-notes'
import { resolveContext, defaultSelection } from '../src/entities/context'
import { createNoteContext } from '../src/entities/context/note-context'

const databases = new Set<string>()
const connections: Dexie[] = []
function database(name = 'db-' + crypto.randomUUID()) {
  const db = new NotesDatabase(name)
  connections.push(db)
  databases.add(name)
  return db
}
function key() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
}
const context = resolveContext('https://private.example/project')
const other = resolveContext('', {
  ...defaultSelection,
  type: 'custom',
  group: 'Private Group',
})

afterEach(async () => {
  for (const db of connections.splice(0)) db.close()
  for (const name of databases) await Dexie.delete(name)
  databases.clear()
})

test('encrypted CRUD survives reopen, keeps contexts isolated and stores only opaque metadata', async () => {
  const db = database(),
    secret = await key()
  const notes = createNotesService(new DexieNoteRepository(db, secret))
  const first = await notes.create(context, {
    title: 'Private Title',
    content: 'private body',
    tags: ['private tag'],
  })
  await notes.create(other)
  const raw = await db.notes.get(first.id)
  expect(Object.keys(raw!).sort()).toEqual([
    'ciphertext',
    'contextKey',
    'id',
    'iv',
  ])
  expect(raw!.iv.byteLength).toBe(12)
  const rawContext = await db.contexts.get(raw!.contextKey)
  expect(Object.keys(rawContext!).sort()).toEqual(['ciphertext', 'id', 'iv'])
  expect(rawContext!.id).not.toContain('private')
  expect(new TextDecoder().decode(raw!.ciphertext)).not.toContain(
    'Private Title',
  )
  const edited = await notes.update(first.id, { isFavorite: true })
  expect((await db.notes.get(first.id))!.iv).not.toEqual(raw!.iv)
  db.close()
  const reopened = new DexieNoteRepository(database(db.name), secret)
  expect(await reopened.getByContext(context.id)).toEqual([edited])
  expect(await reopened.getById(first.id)).toEqual(edited)
  expect((await reopened.getContext(context.id))?.createdAt).toBe(
    first.createdAt,
  )
  expect(await reopened.getContext('unknown')).toBeNull()
  await reopened.delete(first.id)
  await reopened.delete(first.id)
  expect(await reopened.getByContext(context.id)).toEqual([])
  expect(await reopened.getByContext(other.id)).toHaveLength(1)
})

test('a late duplicate note insertion rolls back the new context', async () => {
  const db = database(),
    notes = createNotesService(
      new DexieNoteRepository(db, await key()),
      () => 10,
      () => 'duplicate',
    )
  const existing = await notes.create(context)
  await expect(notes.create(other)).rejects.toMatchObject({ code: 'conflict' })
  expect(await db.contexts.count()).toBe(1)
  expect(await notes.getById(existing.id)).toEqual(existing)
})

test('independent connections share one context and cannot overwrite a concurrent edit', async () => {
  const db = database(),
    secret = await key()
  const a = createNotesService(new DexieNoteRepository(db, secret))
  const b = createNotesService(
    new DexieNoteRepository(database(db.name), secret),
  )
  const [first] = await Promise.all([a.create(context), b.create(context)])
  expect(await db.contexts.count()).toBe(1)
  const results = await Promise.allSettled([
    a.update(first.id, { title: 'A' }, first.updatedAt),
    b.update(first.id, { title: 'B' }, first.updatedAt),
  ])
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1)
  expect(results.find((result) => result.status === 'rejected')).toMatchObject({
    reason: { code: 'conflict' },
  })
  await expect(a.update('missing', { title: 'x' })).rejects.toMatchObject({
    code: 'not-found',
  })
})

test('wrong keys and tampered links fail authentication', async () => {
  const db = database(),
    repository = new DexieNoteRepository(db, await key())
  const notes = createNotesService(repository)
  const a = await notes.create(context),
    b = await notes.create(other)
  const wrong = new DexieNoteRepository(db, await key())
  await expect(wrong.getById(a.id)).rejects.toBeInstanceOf(
    DatabaseIntegrityError,
  )
  await expect(wrong.delete(a.id)).rejects.toBeInstanceOf(
    DatabaseIntegrityError,
  )
  const second = await db.notes.get(b.id)
  await db.notes.update(a.id, { contextKey: second!.contextKey })
  await expect(repository.getByContext(other.id)).rejects.toBeInstanceOf(
    DatabaseIntegrityError,
  )
})

test('upgrading a v1 database builds the context index without rewriting encrypted data', async () => {
  const db = database(),
    legacy = new Dexie(db.name)
  connections.push(legacy)
  legacy.version(1).stores({
    notes: 'id',
    contexts: 'id',
    settings: 'key',
    cryptoMetadata: 'key',
  })
  const secret = await key(),
    cipher = new RecordCipher(secret)
  const owner = createNoteContext(context, 1),
    contextKey = crypto.randomUUID()
  const note = {
    id: crypto.randomUUID(),
    contextId: owner.id,
    title: 'existing',
    content: '',
    isFavorite: false,
    tags: [],
    createdAt: 1,
    updatedAt: 1,
  }
  const encrypted = await cipher.encrypt(note, ['notes', note.id, contextKey])
  await legacy.table('contexts').add({
    id: contextKey,
    ...(await cipher.encrypt(owner, ['contexts', contextKey])),
  })
  await legacy.table('notes').add({ id: note.id, contextKey, ...encrypted })
  await legacy.table('settings').put({ key: 'theme', value: 'dark' })
  legacy.close()
  await db.open()
  expect(db.verno).toBe(3)
  expect(await db.settings.get('theme')).toEqual({
    key: 'theme',
    value: 'dark',
  })
  expect(await db.notes.where('contextKey').equals(contextKey).count()).toBe(1)
  expect((await db.notes.get(note.id))!.ciphertext).toEqual(
    encrypted.ciphertext,
  )
  expect(
    await new DexieNoteRepository(db, secret).getByContext(context.id),
  ).toEqual([note])
})
