import type { NoteContext } from '@entities/context/note-context'
import type { Note } from '@entities/note/model'

export class NoteRepositoryError extends Error {
  readonly code: 'not-found' | 'conflict'
  constructor(code: NoteRepositoryError['code'], message: string) {
    super(message)
    this.name = 'NoteRepositoryError'
    this.code = code
  }
}

export interface NoteRepository {
  /** Insert the note and ensure its context exists in a single transaction. */
  create(note: Note, context: NoteContext): Promise<void>
  /** Compare and write atomically using the version read by the caller. */
  update(note: Note, expectedUpdatedAt: number): Promise<void>
  delete(id: string): Promise<void>
  getById(id: string): Promise<Note | null>
  getByContext(contextId: string): Promise<Note[]>
  getContext(contextId: string): Promise<NoteContext | null>
}

export function assertNoteUpdate(
  current: Note | null,
  next: Note,
  expectedUpdatedAt: number,
): void {
  if (!current) throw new NoteRepositoryError('not-found', 'Заметка не найдена')
  if (
    current.updatedAt !== expectedUpdatedAt ||
    next.updatedAt <= current.updatedAt ||
    current.createdAt !== next.createdAt ||
    current.contextId !== next.contextId
  )
    throw new NoteRepositoryError(
      'conflict',
      'Версия или принадлежность заметки изменилась',
    )
}
