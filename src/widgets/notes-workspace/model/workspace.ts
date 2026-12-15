import { computed, ref, watch } from 'vue'
import type { Note, NotePatch } from '@entities/note'
import type { ResolvedContext } from '@entities/context'
import type {
  Command,
  Event,
} from '@infrastructure/messaging/workspace-protocol'
import { documentText } from '@features/edit-note/document'

export function workspace(request: (command: Command) => Promise<Note[]>) {
  const unlocked = ref(false),
    notes = ref<Note[]>([]),
    active = ref(''),
    context = ref<ResolvedContext>()
  const search = ref(''),
    favorites = ref(false),
    tag = ref(''),
    error = ref(''),
    busy = ref(false)
  const status = ref<'saved' | 'saving' | 'error'>('saved')
  const selected = computed(() =>
    notes.value.find((n) => n.id === active.value),
  )
  const tags = computed(() =>
    [...new Set(notes.value.flatMap((n) => n.tags))].sort(),
  )
  let previews = new WeakMap<Note, { content: string; text: string }>()
  function previewText(note: Note) {
    const { content } = note
    const cached = previews.get(note)
    if (cached?.content === content) return cached.text
    const text = documentText(content)
    previews.set(note, { content, text })
    return text
  }
  const sortedNotes = computed(() =>
    [...notes.value].sort(
      (a, b) =>
        Number(b.isFavorite) - Number(a.isFavorite) ||
        b.updatedAt - a.updatedAt,
    ),
  )
  const filtered = computed(() => {
    const q = search.value.trim().toLocaleLowerCase()
    return sortedNotes.value.filter(
      (n) =>
        (!favorites.value || n.isFavorite) &&
        (!tag.value || n.tags.includes(tag.value)) &&
        (!q ||
          [n.title, previewText(n), ...n.tags]
            .join(' ')
            .toLocaleLowerCase()
            .includes(q)),
    )
  })
  let generation = 0
  let refreshPending = false
  watch(busy, (value) => {
    if (value || !refreshPending) return
    refreshPending = false
    if (!active.value) void load()
  })
  function fail(e: unknown) {
    error.value = e instanceof Error ? e.message : 'Ошибка хранилища'
  }
  function clear() {
    generation++
    refreshPending = false
    previews = new WeakMap()
    active.value = ''
    notes.value = []
    search.value = ''
    favorites.value = false
    tag.value = ''
    error.value = ''
    busy.value = false
    status.value = 'saved'
  }
  async function load() {
    if (!unlocked.value || !context.value) return
    const ticket = ++generation
    busy.value = true
    try {
      const list = await request({ op: 'list', context: context.value })
      if (ticket === generation) {
        notes.value = list
        active.value = ''
        status.value = 'saved'
        error.value = ''
      }
    } catch (e) {
      if (ticket === generation) fail(e)
    } finally {
      if (ticket === generation) busy.value = false
    }
  }
  function receive(event: Exclude<Event, { type: 'reply' }>) {
    if (event.type === 'activated') {
      if (busy.value) refreshPending = true
      else if (!active.value) void load()
    } else if (event.type === 'session') {
      if (!event.unlocked) {
        unlocked.value = false
        clear()
      } else if (!unlocked.value) {
        unlocked.value = true
        void load()
      }
    } else if (event.type === 'context') {
      if (context.value?.id !== event.context.id) {
        context.value = event.context
        clear()
        void load()
      }
    } else if (unlocked.value) {
      const note = notes.value.find((n) => n.id === event.handle)
      if (note) {
        note.updatedAt = event.updatedAt
        if (event.copyTitle !== undefined) {
          note.title = event.copyTitle
          error.value =
            'Параллельная правка: ваша версия сохранена отдельной копией.'
        }
      }
      if (active.value === event.handle) {
        status.value = event.status
        if (event.error) error.value = event.error
      }
    }
  }
  async function run(action: () => Promise<void>) {
    if (busy.value) return
    const ticket = generation
    busy.value = true
    error.value = ''
    try {
      await action()
    } catch (e) {
      if (ticket === generation) fail(e)
    } finally {
      if (ticket === generation) busy.value = false
    }
  }
  function create() {
    return run(async () => {
      const ticket = generation
      const [note] = await request({ op: 'create', context: context.value! })
      if (note && generation === ticket) {
        notes.value.unshift(note)
        active.value = note.id
        status.value = 'saved'
      }
    })
  }
  function edit(patch: NotePatch, id = active.value) {
    const n = notes.value.find((note) => note.id === id)
    if (!n) return
    Object.assign(n, patch)
    status.value = 'saving'
    error.value = ''
    const ticket = generation
    void request({ op: 'edit', id: n.id, patch }).catch((e) => {
      if (generation === ticket) {
        status.value = 'error'
        fail(e)
      }
    })
  }
  function back() {
    return run(async () => {
      const id = active.value
      await request({ op: 'flush', id })
      if (active.value === id) await load()
    })
  }
  function remove() {
    return run(async () => {
      const id = active.value
      await request({ op: 'delete', id })
      notes.value = notes.value.filter((n) => n.id !== id)
      if (active.value === id) active.value = ''
    })
  }
  function lock() {
    return run(async () => {
      await request({ op: 'lock' })
    })
  }
  return {
    unlocked,
    notes,
    active,
    context,
    search,
    favorites,
    tag,
    tags,
    error,
    busy,
    status,
    selected,
    filtered,
    previewText,
    receive,
    load,
    create,
    edit,
    back,
    remove,
    lock,
  }
}
