import { clipboardChanges } from '@infrastructure/browser/clipboard'
import {
  CLIPBOARD_SAMPLE,
  START_CLIPBOARD_CAPTURE,
} from '@infrastructure/messaging/copy-capture'

const field = document.querySelector<HTMLTextAreaElement>('#clipboard')!
let pasted: string | undefined
field.addEventListener('paste', (event) => {
  if (!event.isTrusted) return
  event.preventDefault()
  pasted = event.clipboardData?.getData('text/plain')
})

let session: string | undefined
let timer: number | undefined
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.tab ||
    message?.type !== START_CLIPBOARD_CAPTURE ||
    typeof message.session !== 'string'
  )
    return

  if (session !== message.session) {
    window.clearInterval(timer)
    session = message.session
    const changed = clipboardChanges()
    const activeSession = message.session
    const sample = () => {
      pasted = undefined
      field.focus()
      // The async clipboard API requires a focused document.
      document.execCommand('paste')
      const content = changed(pasted)
      if (content !== undefined)
        void chrome.runtime
          .sendMessage({
            type: CLIPBOARD_SAMPLE,
            session: activeSession,
            content,
          })
          .catch(() =>
            console.warn('Context Notes: сбой захвата буфера обмена'),
          )
    }
    sample()
    timer = window.setInterval(sample, 1000)
  }
  reply(true)
})
