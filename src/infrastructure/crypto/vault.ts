import {
  exportArchive,
  openArchive,
  mergeArchive,
} from '@infrastructure/backup/archive'
import Dexie, { type Transaction } from 'dexie'
import { NotesDatabase, DexieNoteRepository } from '@infrastructure/database'
import { rotateRecords } from '@infrastructure/database/rotate'
import {
  makeCredentials,
  passwordKey,
  verifyKey,
} from '@infrastructure/crypto/password'
import { createNotesService, type NotesService } from '@features/manage-notes'

export type VaultState = 'new' | 'locked' | 'unlocked'
export const AUTO_LOCK_MS = 15 * 60 * 1000

export class Vault {
  #key?: CryptoKey
  private epoch = 0
  private deadline = 0
  private timer?: ReturnType<typeof setTimeout>
  private active = new Set<Transaction>()
  private readonly db: NotesDatabase
  private idleMs: number
  private readonly changed: (state: VaultState) => void
  constructor(
    db: NotesDatabase,
    changed: (state: VaultState) => void = () => {},
    idleMs = AUTO_LOCK_MS,
  ) {
    this.db = db
    this.changed = changed
    this.idleMs = idleMs
  }
  async configured(): Promise<boolean> {
    return !!(await this.db.cryptoMetadata.get('vault'))
  }
  lock(): void {
    ++this.epoch
    this.#key = undefined
    clearTimeout(this.timer)
    for (const tx of this.active) tx.abort()
    this.changed('locked')
  }
  setAutoLock(minutes: number): void {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240)
      throw new Error('Недопустимый интервал блокировки')
    this.checkExpiry()
    this.idleMs = minutes * 60_000
    if (this.#key) this.touch()
  }
  checkExpiry(): void {
    if (this.#key && Date.now() >= this.deadline) this.lock()
  }
  touch(): void {
    this.checkExpiry()
    if (!this.#key) return
    this.deadline = Date.now() + this.idleMs
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.lock(), this.idleMs)
  }
  private check(ticket: number): void {
    this.checkExpiry()
    if (ticket !== this.epoch) throw new Error('Сессия заблокирована.')
  }
  private activate(ticket: number, key: CryptoKey): void {
    this.check(ticket)
    this.#key = key
    this.deadline = Date.now() + this.idleMs
    this.touch()
    this.changed('unlocked')
  }
  private async transaction<T>(
    mode: 'r' | 'rw',
    ticket: number,
    body: () => Promise<T>,
    includeOpenNotes = false,
  ): Promise<T> {
    return this.db.transaction(
      mode,
      [
        this.db.cryptoMetadata,
        this.db.contexts,
        this.db.notes,
        this.db.settings,
        ...(includeOpenNotes ? [this.db.openNotes, this.db.openContexts] : []),
      ],
      async (tx) => {
        this.check(ticket)
        this.active.add(tx)
        try {
          const result = await body()
          this.check(ticket)
          return result
        } finally {
          this.active.delete(tx)
        }
      },
    )
  }
  private async metadata() {
    const row = await this.db.cryptoMetadata.get('vault')
    if (!row) throw new Error('Мастер-пароль ещё не создан.')
    return row
  }
  async create(password: string): Promise<void> {
    const ticket = ++this.epoch
    const { key, metadata } = await makeCredentials(password)
    await this.transaction('rw', ticket, async () => {
      if (await this.configured()) throw new Error('Мастер-пароль уже создан.')
      if ((await this.db.notes.count()) || (await this.db.contexts.count()))
        throw new Error('В базе есть данные без параметров мастер-пароля.')
      await this.db.cryptoMetadata.add(metadata)
    })
    this.activate(ticket, key)
  }
  async unlock(password: string): Promise<void> {
    this.lock()
    const ticket = this.epoch
    const key = await passwordKey(password, await this.metadata())
    await this.transaction('r', ticket, async () =>
      Dexie.waitFor(verifyKey(key, await this.metadata())),
    )
    this.activate(ticket, key)
  }
  private sessionKey(): CryptoKey {
    this.touch()
    if (!this.#key) throw new Error('Разблокируйте хранилище.')
    return this.#key
  }
  async changePassword(current: string, password: string): Promise<void> {
    this.sessionKey()
    const ticket = this.epoch
    const oldKey = await passwordKey(current, await this.metadata())
    this.check(ticket)
    const replacement = await makeCredentials(password)
    await this.transaction('rw', ticket, async () => {
      await Dexie.waitFor(verifyKey(oldKey, await this.metadata()))
      await rotateRecords(this.db, oldKey, replacement.key)
      await this.db.cryptoMetadata.put(replacement.metadata)
    })
    this.activate(ticket, replacement.key)
  }
  async exportBackup(): Promise<string> {
    const key = this.sessionKey(),
      ticket = this.epoch
    const text = await this.transaction(
      'r',
      ticket,
      async () => {
        const meta = await this.metadata()
        await Dexie.waitFor(verifyKey(key, meta))
        return exportArchive(this.db, key, meta)
      },
      true,
    )
    this.check(ticket)
    return text
  }
  async importBackup(text: string, password: string) {
    this.checkExpiry()
    const ticket = this.epoch,
      current = this.#key
    const archive = await openArchive(text, password)
    const result = await this.transaction(
      'rw',
      ticket,
      async () => {
        if (await this.configured()) {
          if (!current)
            throw new Error('Сначала разблокируйте текущее хранилище.')
          await Dexie.waitFor(verifyKey(current, await this.metadata()))
        } else {
          if (
            current ||
            (await this.db.notes.count()) ||
            (await this.db.contexts.count())
          )
            throw new Error('Несогласованное состояние хранилища.')
          await this.db.cryptoMetadata.add(archive.metadata)
        }
        return mergeArchive(this.db, current ?? archive.key, archive.data)
      },
      true,
    )
    this.activate(ticket, current ?? archive.key)
    return result
  }
  private async use<T>(
    mode: 'r' | 'rw',
    operation: (service: NotesService) => Promise<T>,
  ): Promise<T> {
    const key = this.sessionKey(),
      ticket = this.epoch
    const result = await this.transaction(mode, ticket, async () => {
      await Dexie.waitFor(verifyKey(key, await this.metadata()))
      return operation(
        createNotesService(new DexieNoteRepository(this.db, key)),
      )
    })
    this.check(ticket)
    return result
  }
  readonly notes: NotesService = {
    create: (...args) => this.use('rw', (s) => s.create(...args)),
    update: (...args) => this.use('rw', (s) => s.update(...args)),
    delete: (...args) => this.use('rw', (s) => s.delete(...args)),
    getById: (...args) => this.use('r', (s) => s.getById(...args)),
    getByContext: (...args) => this.use('r', (s) => s.getByContext(...args)),
  }
}
