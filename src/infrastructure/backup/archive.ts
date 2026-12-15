import Dexie from 'dexie'
import { z } from 'zod'
import { noteSchema } from '@entities/note'
import { noteContextSchema } from '@entities/context/note-context'
import { preferencesSchema, sharedSchema } from '@entities/settings'
import { passwordKey } from '@infrastructure/crypto/password'
import { RecordCipher } from '@infrastructure/database/record-cipher'
import {
  noteIdentity,
  contextIdentity,
} from '@infrastructure/database/record-identity'
import {
  readPreferences,
  writePreferences,
  readShared,
  writeShared,
} from '@infrastructure/database/settings'
import type {
  Envelope,
  CryptoMetadataRow,
  NotesDatabase,
} from '@infrastructure/database/schema'

const identity = ['backup', '1']
const collection = z.strictObject({
  notes: z.array(noteSchema),
  contexts: z.array(noteContextSchema),
})
const body = collection.extend({
  open: collection.optional(),
  preferences: preferencesSchema,
  panel: sharedSchema.nullable(),
})
const envelope = z.strictObject({ iv: z.string(), ciphertext: z.string() })
const header = z.strictObject({
  format: z.literal('context-notes'),
  version: z.literal(1),
  crypto: z.strictObject({
    encryptionVersion: z.literal(1),
    kdfAlgorithm: z.literal('PBKDF2-SHA256'),
    iterations: z.number().int(),
    salt: z.string(),
    verification: envelope,
  }),
  payload: envelope,
})
function encode(data: Uint8Array<ArrayBuffer>) {
  let binary = ''
  for (let i = 0; i < data.length; i += 8192)
    binary += String.fromCharCode(...data.subarray(i, i + 8192))
  return btoa(binary)
}
function decode(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
function pack(row: Envelope) {
  return {
    iv: encode(row.iv),
    ciphertext: encode(new Uint8Array(row.ciphertext)),
  }
}
function unpack(row: z.infer<typeof envelope>): Envelope {
  const iv = decode(row.iv)
  if (iv.length !== 12) throw new Error('Некорректный IV резервной копии.')
  return { iv, ciphertext: decode(row.ciphertext).buffer }
}
function verifyRelations(data: z.infer<typeof collection>) {
  const ids = new Set(data.contexts.map((c) => c.id))
  if (
    ids.size !== data.contexts.length ||
    new Set(data.notes.map((n) => n.id)).size !== data.notes.length ||
    data.notes.some((n) => !ids.has(n.contextId))
  )
    throw new Error(
      'В копии дублируются идентификаторы или отсутствует контекст заметки.',
    )
}
export async function exportArchive(
  db: NotesDatabase,
  key: CryptoKey,
  meta: CryptoMetadataRow,
): Promise<string> {
  const cipher = new RecordCipher(key)
  const owners = new Map<string, string>()
  const contexts = []
  for (const row of await db.contexts.toArray()) {
    const ctx = noteContextSchema.parse(
      await Dexie.waitFor(cipher.decrypt(row, contextIdentity(row.id))),
    )
    contexts.push(ctx)
    owners.set(row.id, ctx.id)
  }
  const notes = []
  for (const row of await db.notes.toArray()) {
    const n = noteSchema.parse(
      await Dexie.waitFor(
        cipher.decrypt(row, noteIdentity(row.id, row.contextKey)),
      ),
    )
    if (n.id !== row.id || owners.get(row.contextKey) !== n.contextId)
      throw new Error('Повреждена связь заметки с контекстом.')
    notes.push(n)
  }
  const open = collection.parse({
    notes: await db.openNotes.toArray(),
    contexts: await db.openContexts.toArray(),
  })
  verifyRelations(open)
  const data = {
    ...(open.contexts.length ? { open } : {}),
    contexts,
    notes,
    preferences: await readPreferences(db),
    panel: await readShared(db),
  }
  verifyRelations(data)
  const payload = await Dexie.waitFor(cipher.encrypt(data, identity))
  const { iterations, encryptionVersion, kdfAlgorithm } = meta
  return JSON.stringify({
    format: 'context-notes',
    version: 1,
    crypto: {
      iterations,
      encryptionVersion,
      kdfAlgorithm,
      salt: encode(meta.salt),
      verification: pack(meta.verification),
    },
    payload: pack(payload),
  })
}
export async function openArchive(text: string, password: string) {
  const parsed = header.safeParse(JSON.parse(text))
  if (!parsed.success)
    throw new Error(
      'Неподдерживаемая версия или неверный формат резервной копии.',
    )
  const { crypto: info, payload } = parsed.data
  const metadata: CryptoMetadataRow = {
    ...info,
    key: 'vault',
    salt: decode(info.salt),
    verification: unpack(info.verification),
  }
  const key = await passwordKey(password, metadata)
  const data = body.parse(
    await new RecordCipher(key).decrypt(unpack(payload), identity),
  )
  verifyRelations(data)
  if (data.open) verifyRelations(data.open)
  return { key, metadata, data }
}
export async function mergeArchive(
  db: NotesDatabase,
  key: CryptoKey,
  data: z.infer<typeof body>,
) {
  const cipher = new RecordCipher(key)
  const owners = new Map<string, string>()
  for (const row of await db.contexts.toArray()) {
    const c = noteContextSchema.parse(
      await Dexie.waitFor(cipher.decrypt(row, contextIdentity(row.id))),
    )
    owners.set(c.id, row.id)
  }
  for (const c of data.contexts) {
    if (owners.has(c.id)) continue
    const id = crypto.randomUUID()
    await db.contexts.add({
      id,
      ...(await Dexie.waitFor(cipher.encrypt(c, contextIdentity(id)))),
    })
    owners.set(c.id, id)
  }
  let added = 0
  for (const n of data.notes) {
    const existing = await db.notes.get(n.id)
    if (existing) {
      const old = noteSchema.parse(
        await Dexie.waitFor(
          cipher.decrypt(
            existing,
            noteIdentity(existing.id, existing.contextKey),
          ),
        ),
      )
      if (
        existing.contextKey !== owners.get(n.contextId) ||
        JSON.stringify(old) !== JSON.stringify(n)
      )
        throw new Error('Конфликт версий заметки. Импорт отменён.')
      continue
    }
    const contextKey = owners.get(n.contextId)!
    await db.notes.add({
      id: n.id,
      contextKey,
      ...(await Dexie.waitFor(
        cipher.encrypt(n, noteIdentity(n.id, contextKey)),
      )),
    })
    added++
  }
  if (data.open) {
    for (const context of data.open.contexts) {
      if (!(await db.openContexts.get(context.id)))
        await db.openContexts.add(context)
    }
    for (const note of data.open.notes) {
      const current = await db.openNotes.get(note.id)
      if (current) {
        if (JSON.stringify(noteSchema.parse(current)) !== JSON.stringify(note))
          throw new Error('Конфликт версий открытой заметки. Импорт отменён.')
      } else {
        await db.openNotes.add(note)
        added++
      }
    }
  }
  await writePreferences(db, data.preferences)
  await writeShared(db, data.panel)
  return {
    added,
    skipped: data.notes.length + (data.open?.notes.length ?? 0) - added,
  }
}
