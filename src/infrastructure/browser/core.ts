import {
  REFRESH_REGISTRATION,
  isRegistration,
  type RegistrationReply,
} from '@infrastructure/messaging/registration'

const tabKey = (tabId: number): string => `tab:${tabId}`

export function startExtensionCore(
  api: Pick<typeof chrome, 'runtime' | 'storage' | 'tabs'>,
): void {
  api.runtime.onMessage.addListener(
    (message: unknown, sender, respond: (reply: RegistrationReply) => void) => {
      if (!isRegistration(message)) return
      const tabId = sender.tab?.id
      if (
        sender.id !== api.runtime.id ||
        tabId === undefined ||
        tabId < 0 ||
        sender.frameId !== 0 ||
        !sender.documentId ||
        !/^https?:\/\//i.test(sender.url ?? '')
      ) {
        respond({ ok: false, error: 'invalid-sender' })
        return
      }
      void api.storage.session.set({ [tabKey(tabId)]: sender.documentId }).then(
        () => respond({ ok: true }),
        () => respond({ ok: false, error: 'storage-failure' }),
      )
      return true
    },
  )

  function forget(tabId: number): void {
    void api.storage.session.remove(tabKey(tabId)).catch((error: unknown) => {
      console.warn('Context Notes: ошибка очистки реестра вкладок', error)
    })
  }
  api.tabs.onRemoved.addListener(forget)
  api.tabs.onReplaced.addListener((_added, removed) => forget(removed))
  api.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status === 'loading') forget(tabId)
    if (change.status === 'complete') {
      void api.tabs
        .sendMessage(tabId, REFRESH_REGISTRATION, { frameId: 0 })
        .catch((error: unknown) => {
          if (
            error instanceof Error &&
            /Receiving end does not exist|No tab with id|tab was closed/i.test(
              error.message,
            )
          )
            return
          console.warn('Context Notes: ошибка связи со вкладкой', error)
        })
    }
  })
}
