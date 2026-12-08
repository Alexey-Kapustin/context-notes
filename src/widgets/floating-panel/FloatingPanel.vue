<script setup lang="ts">
import { watchTheme } from '../../infrastructure/browser/theme'
import { palettes, type Palette } from '../../entities/settings/palettes'
import { type Theme } from '../../entities/settings'
import { Pin } from '@lucide/vue'
import WorkspaceFrame from '../notes-workspace/WorkspaceFrame.vue'
import ContextSwitcher from '../../features/switch-context/ContextSwitcher.vue'
import type { ContextSelection, ResolvedContext } from '../../entities/context'
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'
import {
  clamp,
  fromPoint,
  MAX_WIDTH,
  MIN_WIDTH,
  placement,
  type Mode,
  type Panel,
} from '../../entities/panel'

const props = defineProps<{
  palette: Palette
  theme: Theme
  updatePanel: (patch: Partial<Panel>) => Promise<void>
  activation: number
  panel: Panel
  mode: Mode
  context: ResolvedContext
  selection: ContextSelection
  error: string
}>()
const emit = defineEmits<{
  select: [Mode]
  contextChange: [ContextSelection]
}>()
const resolvedTheme = ref<'light' | 'dark'>('light')
const { refresh, stop } = watchTheme(
  () => props.theme,
  (theme) => {
    resolvedTheme.value = theme
  },
)
watch(() => props.theme, refresh)
onUnmounted(stop)
const encrypted = ref(false)
const box = useTemplateRef<HTMLElement>('box')
const screen = ref({ width: innerWidth, height: innerHeight })
const measured = ref({ width: 0, height: 0 })
const preview = ref<Partial<Panel>>({})
const panel = computed(() => ({ ...props.panel, ...preview.value }))
const open = computed(() => panel.value.visibility === 'open')
const coords = computed(() =>
  placement(
    panel.value.position,
    open.value
      ? Math.min(panel.value.width, screen.value.width)
      : measured.value.width,
    measured.value.height,
    screen.value.width,
    screen.value.height,
  ),
)
function resizeViewport() {
  screen.value = { width: innerWidth, height: innerHeight }
}
let observer: ResizeObserver
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const size = entry?.borderBoxSize[0]
    if (size)
      measured.value = { width: size.inlineSize, height: size.blockSize }
  })
  if (box.value) observer.observe(box.value)
  window.addEventListener('resize', resizeViewport)
})
onUnmounted(() => {
  observer.disconnect()
  cancelAnimationFrame(frame)
  window.removeEventListener('resize', resizeViewport)
})

let frame = 0
let latest: PointerEvent | undefined
let revision = 0
let gesture:
  | { id: number; kind: 'move' | 'resize'; x: number; y: number; rect: DOMRect }
  | undefined
function start(e: PointerEvent, kind: 'move' | 'resize') {
  if (e.button !== 0 || !box.value || gesture) return
  revision++
  gesture = {
    id: e.pointerId,
    kind,
    x: e.clientX,
    y: e.clientY,
    rect: box.value.getBoundingClientRect(),
  }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  if (gesture?.id !== e.pointerId) return
  latest = e
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    if (latest) updatePreview(latest)
  })
}
function updatePreview(e: PointerEvent) {
  if (!gesture || e.pointerId !== gesture.id) return
  const { kind, x, y, rect } = gesture
  const dx = e.clientX - x
  if (kind === 'resize') {
    const sign = panel.value.position.side === 'right' ? -1 : 1
    preview.value = {
      width: clamp(rect.width + sign * dx, MAX_WIDTH, MIN_WIDTH),
    }
  } else {
    preview.value = {
      position: fromPoint(
        rect.left + dx,
        rect.top + e.clientY - y,
        rect.width,
        rect.height,
        innerWidth,
        innerHeight,
      ),
    }
  }
}
function end(e: PointerEvent) {
  if (gesture?.id !== e.pointerId) return
  cancelAnimationFrame(frame)
  frame = 0
  latest = undefined
  if (
    e.type !== 'pointerup' ||
    (gesture.x === e.clientX && gesture.y === e.clientY)
  ) {
    gesture = undefined
    preview.value = {}
    return
  }
  updatePreview(e)
  gesture = undefined
  const completed = revision
  void props.updatePanel(preview.value).finally(() => {
    if (completed === revision) preview.value = {}
  })
}
function keyboard(e: KeyboardEvent, resizing = false) {
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [-16, 0],
    ArrowRight: [16, 0],
    ArrowUp: [0, -16],
    ArrowDown: [0, 16],
  }
  const delta = arrows[e.key]
  if (!delta || !box.value) return
  e.preventDefault()
  const r = box.value.getBoundingClientRect()
  if (resizing)
    props.updatePanel({
      width: clamp(
        r.width + delta[0] * (panel.value.position.side === 'right' ? -1 : 1),
        MAX_WIDTH,
        MIN_WIDTH,
      ),
    })
  else
    props.updatePanel({
      position: fromPoint(
        r.left + delta[0],
        r.top + delta[1],
        r.width,
        r.height,
        innerWidth,
        innerHeight,
      ),
    })
}
</script>

<template>
  <aside
    ref="box"
    v-show="panel.visibility !== 'closed'"
    :class="{ open }"
    aria-label="Context Notes"
    :data-theme="resolvedTheme"
    :style="{
      '--hue': palettes[palette].hue,
      translate: coords.left + 'px ' + coords.top + 'px',
      width: open ? panel.width + 'px' : 'auto',
    }"
    @pointermove="move"
    @pointerup="end"
    @pointercancel="end"
    @lostpointercapture="end"
    @keydown.esc.stop="props.updatePanel({ visibility: 'collapsed' })"
  >
    <button
      v-if="!open"
      class="launcher"
      title="Открыть Context Notes"
      @click="props.updatePanel({ visibility: 'open' })"
    >
      <span class="mark">N</span> Заметки
    </button>
    <template v-else>
      <header>
        <button
          class="handle"
          title="Переместить панель мышью или стрелками"
          aria-label="Переместить панель"
          @pointerdown="start($event, 'move')"
          @keydown="keyboard($event)"
        >
          <span class="dots">⠿</span> Context Notes
        </button>
        <button
          class="action"
          :aria-pressed="mode === 'pinned'"
          aria-label="Закрепить панель"
          :title="mode === 'pinned' ? 'Открепить панель' : 'Закрепить панель'"
          @click="emit('select', mode === 'pinned' ? 'context' : 'pinned')"
        >
          <Pin :size="15" :fill="mode === 'pinned' ? 'currentColor' : 'none'" />
        </button>
        <button
          class="action"
          aria-label="Свернуть"
          title="Свернуть"
          @click="props.updatePanel({ visibility: 'collapsed' })"
        >
          −
        </button>
        <button
          class="action"
          aria-label="Закрыть"
          title="Закрыть"
          @click="props.updatePanel({ visibility: 'closed' })"
        >
          ×
        </button>
      </header>
      <section>
        <small>{{
          {
            page: 'Текущая страница',
            domain: 'Домен',
            global: 'Глобальный контекст',
            custom: 'Группа',
          }[context.type]
        }}</small>
        <h2 v-if="context.type === 'custom'">{{ context.label }}</h2>
        <label
          >Заметки
          <select v-model="encrypted">
            <option :value="false">Открытые</option>
            <option :value="true">Зашифрованные</option>
          </select>
        </label>
        <details class="panel-settings">
          <summary>Контекст и режим</summary>
          <ContextSwitcher
            :selection="selection"
            :forced-global="mode === 'global'"
            @change="emit('contextChange', $event)"
          />
          <label
            >Режим панели
            <select
              :value="mode"
              @change="
                emit(
                  'select',
                  ($event.target as HTMLSelectElement).value as Mode,
                )
              "
            >
              <option value="context">По странице</option>
              <option value="pinned">Закреплённый</option>
              <option value="global">Глобальный</option>
            </select>
          </label>
        </details>
        <p v-if="error" role="alert">{{ error }}</p>
      </section>
      <WorkspaceFrame
        :key="String(encrypted)"
        :encrypted="encrypted"
        :palette="palette"
        :context="context"
        :activation="activation"
      />
      <button
        class="resize"
        :class="panel.position.side"
        aria-label="Изменить ширину"
        title="Изменить ширину мышью или стрелками"
        @pointerdown="start($event, 'resize')"
        @keydown="keyboard($event, true)"
      ></button>
    </template>
  </aside>
</template>
