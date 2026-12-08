export const REGISTER_DOCUMENT = 'context-notes/register-document'

export const REFRESH_REGISTRATION = 'context-notes/refresh-registration'

export type RegistrationReply =
  { ok: true } | { ok: false; error: 'invalid-sender' | 'storage-failure' }

export function isRegistration(message: unknown): boolean {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    message.type === REGISTER_DOCUMENT
  )
}

export async function registerDocument(): Promise<void> {
  const reply: unknown = await chrome.runtime.sendMessage({
    type: REGISTER_DOCUMENT,
  })
  if (
    !reply ||
    typeof reply !== 'object' ||
    !('ok' in reply) ||
    reply.ok !== true
  ) {
    throw new Error(
      reply &&
        typeof reply === 'object' &&
        'error' in reply &&
        typeof reply.error === 'string'
        ? reply.error
        : 'Нет подтверждения от service worker',
    )
  }
}
