import type { Note, NotePatch } from '../../entities/note'

export const SAVE_DELAY = 400
/** One writer per open note and client. Serialize writes against the last committed version. */
export class NoteWriter {
  private dirty: NotePatch = {}
  private timer?: ReturnType<typeof setTimeout>
  private running?: Promise<void>
  private disposed = false
  note: Note
  private readonly write: (
    id: string,
    patch: NotePatch,
    version: number,
  ) => Promise<Note>
  private readonly report: (
    status: 'saving' | 'saved' | 'error',
    note: Note,
    error?: string,
  ) => void
  constructor(
    note: Note,
    write: NoteWriter['write'],
    report: NoteWriter['report'],
  ) {
    this.note = note
    this.write = write
    this.report = report
  }
  edit(patch: NotePatch): void {
    if (this.disposed) return
    Object.assign(this.dirty, patch)
    this.report('saving', this.note)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      void this.flush().catch(() => {
        /* Reported to the editor below. */
      })
    }, SAVE_DELAY)
  }
  async flush(): Promise<void> {
    clearTimeout(this.timer)
    if (this.running) {
      await this.running
      return this.flush()
    }
    if (this.disposed || !Object.keys(this.dirty).length) return
    this.running = this.drain().finally(() => {
      this.running = undefined
    })
    await this.running
  }
  private async drain() {
    while (!this.disposed && Object.keys(this.dirty).length) {
      const patch = this.dirty
      this.dirty = {}
      try {
        this.note = await this.write(this.note.id, patch, this.note.updatedAt)
      } catch (error) {
        if (!this.disposed) {
          this.dirty = { ...patch, ...this.dirty }
          this.report(
            'error',
            this.note,
            error instanceof Error ? error.message : 'Ошибка сохранения',
          )
        }
        throw error
      }
    }
    if (!this.disposed) this.report('saved', this.note)
  }
  dispose() {
    this.disposed = true
    clearTimeout(this.timer)
    this.dirty = {}
  }
}
