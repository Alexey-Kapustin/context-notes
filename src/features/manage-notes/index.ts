import { createNoteContext } from '../../entities/context/note-context'
import type { ResolvedContext } from '../../entities/context'
import {
  noteIdSchema,
  notePatchSchema,
  noteSchema,
  NoteRepositoryError,
  type Note,
  type NotePatch,
  type NoteRepository,
} from '../../entities/note'

/** One instance can serve multiple contexts. Every operation identifies its owner explicitly. */
export interface NotesService {
  create(context: ResolvedContext, draft?: NotePatch): Promise<Note>
  getById(id: string): Promise<Note | null>
  getByContext(contextId: string): Promise<Note[]>
  update(
    id: string,
    patch: NotePatch,
    expectedUpdatedAt?: number,
  ): Promise<Note>
  delete(id: string): Promise<void>
}

export function createNotesService(
  repository: NoteRepository,
  now: () => number = Date.now,
  newId: () => string = () => crypto.randomUUID(),
): NotesService {
  return {
    async create(
      context: ResolvedContext,
      draft: NotePatch = {},
    ): Promise<Note> {
      const timestamp = now()
      const owner = createNoteContext(context, timestamp)
      const input = notePatchSchema.parse(draft)
      const note = noteSchema.parse({
        id: newId(),
        contextId: owner.id,
        title: '',
        content: '',
        tags: [],
        isFavorite: false,
        ...input,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      await repository.create(note, owner)
      return note
    },
    async getById(id: string): Promise<Note | null> {
      return repository.getById(noteIdSchema.parse(id))
    },
    async getByContext(contextId: string): Promise<Note[]> {
      return repository.getByContext(noteIdSchema.parse(contextId))
    },
    async update(
      id: string,
      patch: NotePatch,
      expectedUpdatedAt?: number,
    ): Promise<Note> {
      const changes = notePatchSchema.parse(patch)
      const current = await repository.getById(noteIdSchema.parse(id))
      if (!current)
        throw new NoteRepositoryError('not-found', 'Заметка не найдена')
      const note = noteSchema.parse({
        ...current,
        ...changes,
        updatedAt: Math.max(now(), current.updatedAt + 1),
      })
      await repository.update(note, expectedUpdatedAt ?? current.updatedAt)
      return note
    },
    async delete(id: string): Promise<void> {
      return repository.delete(noteIdSchema.parse(id))
    },
  }
}
