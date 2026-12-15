import Dexie from 'dexie'
import {
  noteContextSchema,
  type NoteContext,
} from '@entities/context/note-context'
import {
  assertNoteUpdate,
  noteSchema,
  NoteRepositoryError,
  type Note,
  type NoteRepository,
} from '@entities/note'
import type { NotesDatabase } from '@infrastructure/database/schema'

export class OpenNoteRepository implements NoteRepository {
  private readonly db: NotesDatabase
  constructor(db: NotesDatabase) {
    this.db = db
  }
  async create(note: Note, context: NoteContext) {
    const entry = noteSchema.parse(note)
    const owner = noteContextSchema.parse(context)
    if (owner.id !== entry.contextId)
      throw new NoteRepositoryError(
        'conflict',
        'Заметка привязана к другому контексту',
      )
    try {
      await this.db.transaction(
        'rw',
        this.db.openContexts,
        this.db.openNotes,
        async () => {
          if (!(await this.db.openContexts.get(owner.id)))
            await this.db.openContexts.add(owner)
          await this.db.openNotes.add(entry)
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
  async update(note: Note, expectedUpdatedAt: number) {
    const entry = noteSchema.parse(note)
    await this.db.transaction('rw', this.db.openNotes, async () => {
      assertNoteUpdate(await this.getById(entry.id), entry, expectedUpdatedAt)
      await this.db.openNotes.put(entry)
    })
  }
  delete(id: string) {
    return this.db.openNotes.delete(id)
  }
  async getById(id: string) {
    return (await this.db.openNotes.get(id)) ?? null
  }
  getByContext(id: string) {
    return this.db.openNotes.where('contextId').equals(id).toArray()
  }
  async getContext(id: string) {
    return (await this.db.openContexts.get(id)) ?? null
  }
}
