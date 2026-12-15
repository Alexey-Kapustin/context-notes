<script setup lang="ts">
import { Button } from '@shared/ui/button'
import { Field } from '@shared/ui/field'
import { Input } from '@shared/ui/input'
import { ref } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Quote,
  Link,
  Code,
} from '@lucide/vue'
import { documentContent } from '@features/edit-note/document'
const props = defineProps<{ value: string }>()
const emit = defineEmits<{ change: [string] }>()
const markdown = ref(false),
  source = ref(''),
  linking = ref(false),
  url = ref(''),
  linkError = ref('')
const editor = useEditor({
  extensions: [
    StarterKit.configure({
      link: {
        openOnClick: false,
        autolink: false,
        protocols: ['https', 'http'],
      },
    }),
    Markdown,
  ],
  content: documentContent(props.value),
  injectCSS: false,
  editorProps: {
    attributes: {
      role: 'textbox',
      'aria-label': 'Текст заметки',
      'aria-multiline': 'true',
    },
  },
  onUpdate: ({ editor }) => emit('change', JSON.stringify(editor.getJSON())),
})
function toggleMarkdown() {
  if (!editor.value) return
  if (!markdown.value) source.value = editor.value.getMarkdown()
  markdown.value = !markdown.value
}
function editMarkdown() {
  editor.value?.commands.setContent(source.value, {
    contentType: 'markdown',
    emitUpdate: true,
  })
}
function toggleLink() {
  url.value = editor.value?.getAttributes('link').href ?? ''
  linkError.value = ''
  linking.value = !linking.value
}
function applyLink() {
  const ed = editor.value
  if (!ed) return
  if (!url.value) ed.chain().focus().extendMarkRange('link').unsetLink().run()
  else {
    try {
      const href = new URL(url.value)
      if (!['http:', 'https:', 'mailto:'].includes(href.protocol))
        throw new Error()
    } catch {
      linkError.value = 'Введите адрес HTTP(S) или mailto.'
      return
    }
    const chain = ed.chain().focus().extendMarkRange('link')
    if (ed.state.selection.empty)
      chain
        .insertContent({
          type: 'text',
          text: url.value,
          marks: [{ type: 'link', attrs: { href: url.value } }],
        })
        .run()
    else chain.setLink({ href: url.value }).run()
  }
  linking.value = false
}
const controls = [
  {
    label: 'Полужирный',
    icon: Bold,
    mark: 'bold',
    run: () => editor.value?.chain().focus().toggleBold().run(),
  },
  {
    label: 'Курсив',
    icon: Italic,
    mark: 'italic',
    run: () => editor.value?.chain().focus().toggleItalic().run(),
  },
  {
    label: 'Подчёркнутый',
    icon: Underline,
    mark: 'underline',
    run: () => editor.value?.chain().focus().toggleUnderline().run(),
  },
  {
    label: 'Маркированный список',
    icon: List,
    mark: 'bulletList',
    run: () => editor.value?.chain().focus().toggleBulletList().run(),
  },
  {
    label: 'Нумерованный список',
    icon: ListOrdered,
    mark: 'orderedList',
    run: () => editor.value?.chain().focus().toggleOrderedList().run(),
  },
  {
    label: 'Цитата',
    icon: Quote,
    mark: 'blockquote',
    run: () => editor.value?.chain().focus().toggleBlockquote().run(),
  },
]
</script>
<template>
  <div class="toolbar" role="toolbar" aria-label="Форматирование">
    <Button
      v-for="c in controls"
      :key="c.mark"
      :aria-label="c.label"
      :title="c.label"
      :aria-pressed="editor?.isActive(c.mark)"
      :disabled="markdown"
      @mousedown.prevent
      @click="c.run"
    >
      <component :is="c.icon" />
    </Button>
    <Button
      aria-label="Ссылка"
      title="Ссылка"
      :disabled="markdown"
      @mousedown.prevent
      @click="toggleLink"
    >
      <Link />
    </Button>
    <Button
      aria-label="Markdown"
      title="Markdown"
      :aria-pressed="markdown"
      @click="toggleMarkdown"
    >
      <Code />
    </Button>
  </div>
  <form v-if="linking" @submit.prevent="applyLink">
    <Field label="Адрес ссылки">
      <Input v-model="url" />
    </Field>
    <Button type="submit">Применить</Button>
    <Button @click="linking = false">Отмена</Button>
    <small role="alert">{{ linkError }}</small>
  </form>
  <textarea
    v-if="markdown"
    v-model="source"
    aria-label="Текст Markdown"
    class="source"
    @input="editMarkdown"
  />
  <EditorContent v-show="!markdown" :editor="editor" />
</template>
