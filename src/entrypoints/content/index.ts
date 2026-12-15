import { mountPanel } from '@app/panel'
import { CLIPBOARD_TAB_URL } from '@infrastructure/messaging/copy-capture'
import {
  REFRESH_REGISTRATION,
  registerDocument,
} from '@infrastructure/messaging/registration'

function register(): void {
  void registerDocument().catch((error: unknown) => {
    console.warn('Context Notes: не удалось зарегистрировать вкладку', error)
  })
}

chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return
  if (message === REFRESH_REGISTRATION) {
    register()
    respond({ ok: true })
  }
  if (message === CLIPBOARD_TAB_URL) respond(location.href)
})

window.addEventListener('pageshow', (event) => {
  if (event.persisted) register()
})
document.addEventListener('prerenderingchange', register, { once: true })
register()
mountPanel()
