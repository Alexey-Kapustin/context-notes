import {
  noteContextSchema,
  type NoteContext,
} from '../../entities/context/note-context'
import {
  noteSchema,
  assertNoteUpdate,
  NoteRepositoryError,
  type Note,
  type NoteRepository,
} from '../../entities/note'

export class MemoryNoteRepository implements NoteRepository {
  private readonly notes = new Map<string, Note>()
  private readonly contexts = new Map<string, NoteContext>()

  async create(note: Note, context: NoteContext): Promise<void> {
    const entry = noteSchema.parse(note)
    const owner = noteContextSchema.parse(context)
    if (entry.contextId !== owner.id || this.notes.has(entry.id))
      throw new NoteRepositoryError(
        'conflict',
        'Конфликт идентификатора заметки или контекста',
      )
    if (!this.contexts.has(owner.id)) this.contexts.set(owner.id, owner)
    this.notes.set(entry.id, entry)
  }

  async update(note: Note, expectedUpdatedAt: number): Promise<void> {
    const entry = noteSchema.parse(note)
    const current = this.notes.get(entry.id)
    assertNoteUpdate(current ?? null, entry, expectedUpdatedAt)
    this.notes.set(entry.id, entry)
  }

  async delete(id: string): Promise<void> {
    this.notes.delete(id)
  }
  async getById(id: string): Promise<Note | null> {
    return structuredClone(this.notes.get(id) ?? null)
  }
  async getByContext(contextId: string): Promise<Note[]> {
    return structuredClone(
      Array.from(this.notes.values()).filter(
        (note) => note.contextId === contextId,
      ),
    )
  }
  async getContext(contextId: string): Promise<NoteContext | null> {
    return structuredClone(this.contexts.get(contextId) ?? null)
  }
}
