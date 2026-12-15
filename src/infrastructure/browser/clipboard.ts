export async function copyToClipboard(text: string): Promise<void> {
  const clipboard = navigator.clipboard
  if (!clipboard) throw new Error('Clipboard API is unavailable')
  await clipboard.writeText(text)
}

export function clipboardChanges() {
  let previous: string | undefined
  return (text: string | undefined) => {
    if (text === undefined || text === previous) return
    const initialized = previous !== undefined
    previous = text
    if (initialized && text.trim()) return text
  }
}
