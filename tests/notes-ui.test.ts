import { afterEach, expect, test, vi } from 'vitest'
import { NoteWriter, SAVE_DELAY } from '@features/edit-note/autosave'
import { workspace } from '@widgets/notes-workspace/model/workspace'
import {
  documentContent,
  documentText,
  plainTextDocument,
} from '@features/edit-note/document'
import type { Note, NotePatch } from '@entities/note'
import { resolveContext } from '@entities/context'
const ctx = resolveContext('https://example.test/a')
const initial: Note = {
  id: 'a',
  contextId: ctx.id,
  title: 'A',
  content: '',
  createdAt: 1,
  updatedAt: 1,
  tags: [],
  isFavorite: false,
}
afterEach(() => vi.useRealTimers())
test('debounces patches and flushes captured fields against the last committed version', async () => {
  vi.useFakeTimers()
  const write = vi.fn(
    async (_id: string, patch: NotePatch, version: number) => ({
      ...initial,
      ...patch,
      updatedAt: version + 1,
    }),
  )
  const w = new NoteWriter(initial, write, () => {})
  w.edit({ title: 'one' })
  w.edit({ title: 'two', tags: ['work'] })
  await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1)
  expect(write).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  w.edit({ isFavorite: true })
  await w.flush()
  expect(write.mock.calls).toEqual([
    ['a', { title: 'two', tags: ['work'] }, 1],
    ['a', { isFavorite: true }, 2],
  ])
})
test('keeps edits made during an in-flight save and retries a failed write', async () => {
  let release!: () => void
  const gate = new Promise<void>((r) => {
    release = r
  })
  const save = vi.fn(async (_id: string, patch: NotePatch, v: number) => {
    await gate
    return { ...initial, ...patch, updatedAt: v + 1 }
  })
  const w = new NoteWriter(initial, save, () => {})
  w.edit({ title: 'first' })
  const pending = w.flush()
  w.edit({ content: 'second' })
  release()
  await pending
  expect(save.mock.calls[1]).toEqual(['a', { content: 'second' }, 2])
  save.mockRejectedValueOnce(new Error('offline'))
  w.edit({ tags: ['retry'] })
  await expect(w.flush()).rejects.toThrow('offline')
  await w.flush()
  expect(w.note.tags).toEqual(['retry'])
})
test('a late response cannot expose notes from an old context or locked session', async () => {
  const waits: ((n: Note[]) => void)[] = []
  const model = workspace(() => new Promise((r) => waits.push(r)))
  model.receive({ type: 'context', context: ctx })
  model.receive({ type: 'session', unlocked: true })
  model.receive({
    type: 'context',
    context: resolveContext('https://example.test/b'),
  })
  waits[0]!([initial])
  await Promise.resolve()
  expect(model.notes.value).toEqual([])
  model.receive({ type: 'session', unlocked: false })
  waits[1]!([initial])
  await Promise.resolve()
  expect(model.notes.value).toEqual([])
})
test('search combines rich text, tags and favorites within the current context', async () => {
  const content = JSON.stringify(documentContent('Текст встречи'))
  const model = workspace(async () => [
    { ...initial, content, tags: ['работа'], isFavorite: true },
    { ...initial, id: 'b' },
  ])
  model.receive({ type: 'context', context: ctx })
  model.receive({ type: 'session', unlocked: true })
  await Promise.resolve()
  model.search.value = 'ВСТРЕЧИ'
  model.favorites.value = true
  model.tag.value = 'работа'
  expect(model.filtered.value.map((n) => n.id)).toEqual(['a'])
  expect(documentText('{literal}')).toBe('{literal}')
  model.active.value = 'a'
  expect(model.previewText(model.selected.value!)).toBe('Текст встречи')
  model.edit({ content: JSON.stringify(documentContent('Другой текст')) })
  expect(model.previewText(model.selected.value!)).toBe('Другой текст')
  expect(model.filtered.value).toEqual([])
  model.search.value = 'другой'
  expect(model.filtered.value.map((n) => n.id)).toEqual(['a'])
  model.search.value = 'другое'
  expect(model.filtered.value).toEqual([])
})

test('plain text for copying preserves paragraphs and hard breaks', () => {
  const content = JSON.stringify({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Первая строка' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Вторая строка' },
        ],
      },
      { type: 'paragraph' },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Последняя строка' }],
      },
    ],
  })
  expect(documentText(content, '\n')).toBe(
    'Первая строка\nВторая строка\n\nПоследняя строка',
  )
  expect(documentText('Старая\n\nзаметка', '\n')).toBe('Старая\n\nзаметка')
})

test('captured text stays literal even when it looks like an editor document', () => {
  const copied = '{"type":"doc","content":[]}\r\n\r\n  текст'
  const content = JSON.stringify(plainTextDocument(copied))
  expect(documentText(content, '\n')).toBe(
    '{"type":"doc","content":[]}\n\n  текст',
  )
})

test('favorites sort first, then by update time, and can be toggled from the list', async () => {
  const fetch = vi.fn(async () => [
    { ...initial, id: 'favorite-old', isFavorite: true },
    { ...initial, id: 'ordinary', updatedAt: 5 },
    { ...initial, id: 'favorite-new', isFavorite: true, updatedAt: 3 },
  ])
  const model = workspace(fetch)
  model.receive({ type: 'context', context: ctx })
  model.receive({ type: 'session', unlocked: true })
  await Promise.resolve()
  expect(model.filtered.value.map((n) => n.id)).toEqual([
    'favorite-new',
    'favorite-old',
    'ordinary',
  ])
  model.edit({ isFavorite: true }, 'ordinary')
  expect(fetch).toHaveBeenLastCalledWith({
    op: 'edit',
    id: 'ordinary',
    patch: { isFavorite: true },
  })
  expect(model.filtered.value[0]?.id).toBe('ordinary')
})

test('activation refreshes the list but preserves an open editor', async () => {
  const fetch = vi.fn(async () => [initial])
  const model = workspace(fetch)
  model.receive({ type: 'context', context: ctx })
  model.receive({ type: 'session', unlocked: true })
  await Promise.resolve()
  model.receive({ type: 'activated' })
  await Promise.resolve()
  expect(fetch).toHaveBeenCalledTimes(2)
  model.active.value = initial.id
  model.receive({ type: 'activated' })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(model.selected.value?.id).toBe(initial.id)
})
