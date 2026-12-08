const LOCK = 'context-notes/vault/lock'
export function openSecurity(): Promise<void> {
  return chrome.runtime.openOptionsPage()
}
export async function lockSecurity(): Promise<void> {
  try {
    const reply = await chrome.runtime.sendMessage({ type: LOCK })
    if (reply?.ok === false)
      throw new Error('Ошибка сохранения перед блокировкой')
  } catch (error) {
    if (!(
      error instanceof Error &&
      error.message.includes('Receiving end does not exist')
    ))
      throw error
  }
}
export function listenForLock(lock: () => Promise<void>): void {
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (
      message?.type === LOCK &&
      sender.id === chrome.runtime.id &&
      sender.url === chrome.runtime.getURL('index.html')
    ) {
      void lock().then(
        () => reply({ ok: true }),
        () => reply({ ok: false }),
      )
      return true
    }
  })
}
