import Dexie, { type Table } from 'dexie'
import { noteSchema } from '@entities/note'
import { noteContextSchema } from '@entities/context/note-context'
import { RecordCipher } from '@infrastructure/database/record-cipher'
import type { ContextRow, NotesDatabase } from '@infrastructure/database/schema'
import {
  noteIdentity,
  contextIdentity,
} from '@infrastructure/database/record-identity'

export async function rotateRecords(
  db: NotesDatabase,
  oldKey: CryptoKey,
  newKey: CryptoKey,
): Promise<void> {
  const previous = new RecordCipher(oldKey),
    next = new RecordCipher(newKey)
  async function rotate<T extends ContextRow>(
    table: Table<T, string>,
    identity: (row: T) => string[],
    validate: (value: unknown) => unknown,
  ) {
    let last: string | undefined
    const batchSize = 32
    while (true) {
      const query =
        last === undefined ? table.orderBy('id') : table.where('id').above(last)
      const rows: T[] = await query.limit(batchSize).toArray()
      if (!rows.length) return
      for (const row of rows) {
        const aad = identity(row)
        const envelope = await Dexie.waitFor(
          previous
            .decrypt(row, aad)
            .then((value) => next.encrypt(validate(value), aad)),
        )
        await table.put({ ...row, ...envelope })
      }
      last = rows[rows.length - 1]!.id
    }
  }
  await rotate(
    db.contexts,
    (row) => contextIdentity(row.id),
    (v) => noteContextSchema.parse(v),
  )
  await rotate(
    db.notes,
    (row) => noteIdentity(row.id, row.contextKey),
    (v) => noteSchema.parse(v),
  )
}
