import type { Envelope } from '@infrastructure/database/schema'

export class DatabaseIntegrityError extends Error {
  constructor(cause: unknown) {
    super('Не удалось проверить зашифрованную запись', { cause })
    this.name = 'DatabaseIntegrityError'
  }
}

export class RecordCipher {
  private readonly key: CryptoKey
  constructor(key: CryptoKey) {
    if (
      key.algorithm.name !== 'AES-GCM' ||
      (key.algorithm as AesKeyAlgorithm).length !== 256 ||
      !key.usages.includes('encrypt') ||
      !key.usages.includes('decrypt')
    ) {
      throw new TypeError('Требуется ключ AES-256-GCM для чтения и записи')
    }
    this.key = key
  }
  async encrypt(
    value: unknown,
    identity: readonly string[],
  ): Promise<Envelope> {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const bytes = new TextEncoder().encode(JSON.stringify(value))
    try {
      const ciphertext = await crypto.subtle.encrypt(
        this.parameters(iv, identity),
        this.key,
        bytes,
      )
      return { iv, ciphertext }
    } finally {
      bytes.fill(0)
    }
  }
  async decrypt(row: Envelope, identity: readonly string[]): Promise<unknown> {
    try {
      const bytes = await crypto.subtle.decrypt(
        this.parameters(row.iv, identity),
        this.key,
        row.ciphertext,
      )
      try {
        return JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(bytes),
        )
      } finally {
        new Uint8Array(bytes).fill(0)
      }
    } catch (error) {
      throw new DatabaseIntegrityError(error)
    }
  }
  private parameters(
    iv: Uint8Array<ArrayBuffer>,
    identity: readonly string[],
  ): AesGcmParams {
    return {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(
        JSON.stringify(['context-notes', 1, ...identity]),
      ),
    }
  }
}
