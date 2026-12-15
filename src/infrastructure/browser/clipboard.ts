export async function copyToClipboard(text: string): Promise<void> {
  const clipboard = navigator.clipboard
  if (!clipboard) throw new Error('Clipboard API is unavailable')
  await clipboard.writeText(text)
}
