import Dexie, { type Table } from 'dexie'

export const DATABASE_NAME = 'context-notes'
export interface Envelope {
  iv: Uint8Array<ArrayBuffer>
  ciphertext: ArrayBuffer
}
export interface ContextRow extends Envelope {
  id: string
}
export interface NoteRow extends ContextRow {
  contextKey: string
}

export interface CryptoMetadataRow {
  key: 'vault'
  encryptionVersion: number
  kdfAlgorithm: 'PBKDF2-SHA256'
  iterations: number
  salt: Uint8Array<ArrayBuffer>
  verification: Envelope
}

export class NotesDatabase extends Dexie {
  declare notes: Table<NoteRow, string>
  declare contexts: Table<ContextRow, string>

  declare settings: Table<
    { key: string; value: string | number | boolean },
    string
  >
  declare cryptoMetadata: Table<CryptoMetadataRow, string>

  constructor(name = DATABASE_NAME) {
    super(name)
    this.version(1).stores({
      notes: 'id',
      contexts: 'id',
      settings: 'key',
      cryptoMetadata: 'key',
    })
    this.version(2).stores({ notes: 'id,contextKey' })
  }
}
