import { mountPanel } from '../../app/panel'
import {
  REFRESH_REGISTRATION,
  registerDocument,
} from '../../infrastructure/messaging/registration'

function register(): void {
  void registerDocument().catch((error: unknown) => {
    console.warn('Context Notes: не удалось зарегистрировать вкладку', error)
  })
}

chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  if (sender.id === chrome.runtime.id && message === REFRESH_REGISTRATION) {
    register()
    respond({ ok: true })
  }
})

window.addEventListener('pageshow', (event) => {
  if (event.persisted) register()
})
document.addEventListener('prerenderingchange', register, { once: true })
register()
mountPanel()
