import { RecordCipher } from '@infrastructure/database/record-cipher'
import type { CryptoMetadataRow } from '@infrastructure/database/schema'

const KDF = 'PBKDF2-SHA256'
const VERSION = 1
export const MIN_ITERATIONS = 600_000
const MAX_ITERATIONS = 4_000_000
const TARGET_MS = 300
const VERIFY = 'context-notes/vault'
const identity = ['cryptoMetadata', 'vault', 'verification']

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  if (!password.length) throw new Error('Введите мастер-пароль.')
  const bytes = new TextEncoder().encode(password)
  try {
    const material = await crypto.subtle.importKey(
      'raw',
      bytes,
      'PBKDF2',
      false,
      ['deriveKey'],
    )
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )
  } finally {
    bytes.fill(0)
  }
}

export async function makeCredentials(
  password: string,
): Promise<{ key: CryptoKey; metadata: CryptoMetadataRow }> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const start = performance.now()
  let key = await derive(password, salt, MIN_ITERATIONS)
  const elapsed = Math.max(1, performance.now() - start)
  const iterations = Math.min(
    MAX_ITERATIONS,
    Math.max(MIN_ITERATIONS, Math.ceil((MIN_ITERATIONS * TARGET_MS) / elapsed)),
  )
  if (iterations !== MIN_ITERATIONS)
    key = await derive(password, salt, iterations)
  const verification = await new RecordCipher(key).encrypt(VERIFY, identity)
  return {
    key,
    metadata: {
      key: 'vault',
      encryptionVersion: VERSION,
      kdfAlgorithm: KDF,
      salt,
      iterations,
      verification,
    },
  }
}

export async function verifyKey(
  key: CryptoKey,
  row: CryptoMetadataRow,
): Promise<void> {
  if (
    (await new RecordCipher(key).decrypt(row.verification, identity)) !== VERIFY
  )
    throw new Error('Повреждена проверочная запись.')
}
export async function passwordKey(
  password: string,
  row: CryptoMetadataRow,
): Promise<CryptoKey> {
  if (row.encryptionVersion !== VERSION || row.kdfAlgorithm !== KDF)
    throw new Error('Версия шифрования или алгоритм KDF не поддерживается.')
  if (
    !(row.salt instanceof Uint8Array) ||
    row.salt.length < 16 ||
    row.salt.length > 64 ||
    !Number.isSafeInteger(row.iterations) ||
    row.iterations < MIN_ITERATIONS ||
    row.iterations > MAX_ITERATIONS
  )
    throw new Error('Повреждены параметры мастер-пароля.')
  const key = await derive(password, row.salt, row.iterations)
  try {
    await verifyKey(key, row)
  } catch {
    throw new Error('Неверный мастер-пароль или повреждена проверочная запись.')
  }
  return key
}
