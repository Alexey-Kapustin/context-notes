import type { JSONContent } from '@tiptap/core'
export function documentContent(content: string): JSONContent {
  if (content.startsWith('{')) {
    try {
      const parsed = JSON.parse(content)
      if (parsed?.type === 'doc' && Array.isArray(parsed.content)) return parsed
    } catch {
      /* Older notes can contain arbitrary plain text. */
    }
  }
  return {
    type: 'doc',
    content: content
      .split('\n')
      .map((text) =>
        text
          ? { type: 'paragraph', content: [{ type: 'text', text }] }
          : { type: 'paragraph' },
      ),
  }
}
export function documentText(content: string): string {
  function text(node: JSONContent): string {
    if (typeof node?.text === 'string') return node.text
    return Array.isArray(node?.content)
      ? node.content.map(text).join(node.type === 'paragraph' ? '' : ' ')
      : ''
  }
  return text(documentContent(content))
}
