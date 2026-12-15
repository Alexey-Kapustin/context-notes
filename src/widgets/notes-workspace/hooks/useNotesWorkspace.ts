import { onBeforeUnmount, ref, watch } from 'vue'
import { documentText } from '@features/edit-note/document'
import { copyToClipboard } from '@infrastructure/browser/clipboard'
import { connectWorkspace } from '@infrastructure/messaging/workspace-client'
import { CLIPBOARD_PERMISSION } from '@infrastructure/messaging/copy-capture'
import type { CopyCaptureState } from '@infrastructure/messaging/workspace-protocol'
import { workspace } from '@widgets/notes-workspace/model/workspace'

export function useNotesWorkspace() {
  const encrypted = new URLSearchParams(location.search).has('encrypted')
  const model = workspace((command) => client.request(command))
  const captureCopies = ref<CopyCaptureState>()
  const requestingClipboardPermission = ref(false)
  const captureError = ref('')
  const client = connectWorkspace(model.receive, (state) => {
    captureCopies.value = state
    if (state.enabled) captureError.value = ''
  })

  async function toggleCaptureCopies() {
    if (
      !captureCopies.value ||
      captureCopies.value.saving ||
      requestingClipboardPermission.value
    )
      return
    captureError.value = ''
    if (captureCopies.value.enabled) {
      client.setCaptureCopies(false)
      return
    }
    requestingClipboardPermission.value = true
    try {
      if (await chrome.permissions.request(CLIPBOARD_PERMISSION))
        client.setCaptureCopies(true)
      else captureError.value = 'Chrome не разрешил чтение буфера обмена.'
    } catch {
      captureError.value = 'Не удалось запросить доступ к буферу обмена.'
    } finally {
      requestingClipboardPermission.value = false
    }
  }

  const deleting = ref(false)
  const tagText = ref('')
  const copyStatus = ref('')
  let copyAttempt = 0

  function resetCopyStatus() {
    copyAttempt++
    copyStatus.value = ''
  }
  watch([model.active, model.notes], resetCopyStatus)
  watch(model.active, () => {
    deleting.value = false
    tagText.value = model.selected.value?.tags.join(', ') ?? ''
  })

  function changeTags() {
    const tags = tagText.value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
    model.edit({ tags: [...new Set(tags)] })
  }
  async function copyNote(content: string) {
    resetCopyStatus()
    const attempt = copyAttempt
    let message: string
    try {
      await copyToClipboard(documentText(content, '\n'))
      message = 'Текст скопирован'
    } catch {
      message = 'Не удалось скопировать текст'
    }
    if (attempt === copyAttempt) copyStatus.value = message
  }
  onBeforeUnmount(() => {
    resetCopyStatus()
    client.close()
  })

  return {
    model,
    encrypted,
    deleting,
    tagText,
    copyStatus,
    captureCopies,
    requestingClipboardPermission,
    captureError,
    toggleCaptureCopies,
    changeTags,
    copyNote,
    openSecurity: client.security,
  }
}
