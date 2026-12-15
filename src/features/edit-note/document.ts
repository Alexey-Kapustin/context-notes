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
  return plainTextDocument(content)
}

export function plainTextDocument(content: string): JSONContent {
  return {
    type: 'doc',
    content: content
      .split(/\r\n|\n|\r/)
      .map((text) =>
        text
          ? { type: 'paragraph', content: [{ type: 'text', text }] }
          : { type: 'paragraph' },
      ),
  }
}
export function documentText(content: string, blockSeparator = ' '): string {
  function text(node: JSONContent): string {
    if (typeof node?.text === 'string') return node.text
    if (node?.type === 'hardBreak') return blockSeparator
    if (!Array.isArray(node?.content)) return ''
    const inline = ['paragraph', 'heading', 'codeBlock'].includes(
      node.type ?? '',
    )
    return node.content.map(text).join(inline ? '' : blockSeparator)
  }
  return text(documentContent(content))
}
