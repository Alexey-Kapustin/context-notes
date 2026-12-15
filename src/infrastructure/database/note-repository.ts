import Dexie from 'dexie'
import {
  noteContextSchema,
  type NoteContext,
} from '@entities/context/note-context'
import {
  noteSchema,
  NoteRepositoryError,
  assertNoteUpdate,
  type Note,
  type NoteRepository,
} from '@entities/note'
import {
  type NoteRow,
  type NotesDatabase,
} from '@infrastructure/database/schema'
import {
  RecordCipher,
  DatabaseIntegrityError,
} from '@infrastructure/database/record-cipher'

import {
  contextIdentity,
  noteIdentity,
} from '@infrastructure/database/record-identity'

export class DexieNoteRepository implements NoteRepository {
  private readonly db: NotesDatabase
  private readonly cipher: RecordCipher
  constructor(db: NotesDatabase, key: CryptoKey) {
    this.db = db
    this.cipher = new RecordCipher(key)
  }

  private async findContext(
    contextId: string,
  ): Promise<{ key: string; context: NoteContext } | null> {
    for (const row of await this.db.contexts.toArray()) {
      const context = noteContextSchema.parse(
        await this.cipher.decrypt(row, contextIdentity(row.id)),
      )
      if (context.id === contextId) return { key: row.id, context }
    }
    return null
  }
  private async readNote(row: NoteRow): Promise<Note> {
    const note = noteSchema.parse(
      await this.cipher.decrypt(row, noteIdentity(row.id, row.contextKey)),
    )
    if (note.id !== row.id)
      throw new DatabaseIntegrityError(
        new Error('Идентификаторы записи различаются'),
      )
    return note
  }

  async create(note: Note, context: NoteContext): Promise<void> {
    const entry = noteSchema.parse(note)
    const owner = noteContextSchema.parse(context)
    if (entry.contextId !== owner.id)
      throw new NoteRepositoryError(
        'conflict',
        'Заметка привязана к другому контексту',
      )
    try {
      await this.db.transaction(
        'rw',
        this.db.contexts,
        this.db.notes,
        async () => {
          const existing = await Dexie.waitFor(this.findContext(owner.id))
          const contextKey = existing?.key ?? crypto.randomUUID()
          if (!existing) {
            const envelope = await Dexie.waitFor(
              this.cipher.encrypt(owner, contextIdentity(contextKey)),
            )
            await this.db.contexts.add({ id: contextKey, ...envelope })
          }
          const envelope = await Dexie.waitFor(
            this.cipher.encrypt(entry, noteIdentity(entry.id, contextKey)),
          )
          await this.db.notes.add({ id: entry.id, contextKey, ...envelope })
        },
      )
    } catch (error) {
      if (error instanceof Dexie.ConstraintError)
        throw new NoteRepositoryError(
          'conflict',
          'Идентификатор заметки уже занят',
        )
      throw error
    }
  }

  async update(note: Note, expectedUpdatedAt: number): Promise<void> {
    const entry = noteSchema.parse(note)
    await this.db.transaction('rw', this.db.notes, async () => {
      const row = await this.db.notes.get(entry.id)
      if (!row) throw new NoteRepositoryError('not-found', 'Заметка не найдена')
      const current = await Dexie.waitFor(this.readNote(row))
      assertNoteUpdate(current, entry, expectedUpdatedAt)
      const envelope = await Dexie.waitFor(
        this.cipher.encrypt(entry, noteIdentity(row.id, row.contextKey)),
      )
      await this.db.notes.put({ ...row, ...envelope })
    })
  }
  async delete(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.notes, async () => {
      const row = await this.db.notes.get(id)
      if (row) {
        await Dexie.waitFor(this.readNote(row))
        await this.db.notes.delete(id)
      }
    })
  }
  async getById(id: string): Promise<Note | null> {
    const row = await this.db.notes.get(id)
    return row ? Dexie.waitFor(this.readNote(row)) : null
  }
  async getContext(contextId: string): Promise<NoteContext | null> {
    return (await this.findContext(contextId))?.context ?? null
  }
  async getByContext(contextId: string): Promise<Note[]> {
    return this.db.transaction(
      'r',
      this.db.contexts,
      this.db.notes,
      async () => {
        const owner = await Dexie.waitFor(this.findContext(contextId))
        if (!owner) return []
        const rows = await this.db.notes
          .where('contextKey')
          .equals(owner.key)
          .toArray()
        return Dexie.waitFor(Promise.all(rows.map((row) => this.readNote(row))))
      },
    )
  }
}
