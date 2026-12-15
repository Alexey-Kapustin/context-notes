<script setup lang="ts">
import { Button } from '@shared/ui/button'
import { watchTheme } from '@infrastructure/browser/theme'
import { palettes, type Palette } from '@entities/settings/palettes'
import { type Theme } from '@entities/settings'
import { Pin, Settings } from '@lucide/vue'
import WorkspaceFrame from '@widgets/notes-workspace/WorkspaceFrame.vue'
import PanelSettings from '@widgets/floating-panel/PanelSettings.vue'
import type { ContextSelection, ResolvedContext } from '@entities/context'
import { onUnmounted, ref, useTemplateRef, watch } from 'vue'
import type { Mode, Panel } from '@entities/panel'
import { usePanelGeometry } from '@widgets/floating-panel/hooks/usePanelGeometry'

const props = defineProps<{
  palette: Palette
  theme: Theme
  updatePanel: (patch: Partial<Panel>) => Promise<void>
  activation: number
  panel: Panel
  mode: Mode
  captureCopies: boolean
  setCaptureCopies: (enabled: boolean) => Promise<void>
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
const settingsOpen = ref(false)
const box = useTemplateRef<HTMLElement>('box')
const {
  panel,
  open,
  height,
  resizeFromTop,
  coords,
  start,
  move,
  end,
  keyboard,
} = usePanelGeometry(
  box,
  () => props.panel,
  (patch) => props.updatePanel(patch),
)
watch(open, (isOpen) => {
  if (!isOpen) settingsOpen.value = false
})
</script>

<template>
  <aside
    ref="box"
    v-show="panel.visibility !== 'closed'"
    :class="{
      open,
      'custom-height': height !== undefined,
      'resize-from-top': resizeFromTop,
    }"
    aria-label="Context Notes"
    :data-theme="resolvedTheme"
    :style="{
      '--hue': palettes[palette].hue,
      translate: coords.left + 'px ' + coords.top + 'px',
      width: open ? panel.width + 'px' : 'auto',
      height: height === undefined ? 'auto' : height + 'px',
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
        <Button
          class="action icon-action"
          aria-label="Настройки панели"
          aria-controls="panel-settings"
          :aria-expanded="settingsOpen"
          :title="settingsOpen ? 'Скрыть настройки' : 'Показать настройки'"
          @click="settingsOpen = !settingsOpen"
        >
          <Settings :size="16" aria-hidden="true" />
        </Button>
        <Button
          class="action"
          :aria-pressed="mode === 'pinned'"
          aria-label="Закрепить панель"
          :title="mode === 'pinned' ? 'Открепить панель' : 'Закрепить панель'"
          @click="emit('select', mode === 'pinned' ? 'context' : 'pinned')"
        >
          <Pin :size="15" :fill="mode === 'pinned' ? 'currentColor' : 'none'" />
        </Button>
        <Button
          class="action"
          aria-label="Свернуть"
          title="Свернуть"
          @click="props.updatePanel({ visibility: 'collapsed' })"
        >
          −
        </Button>
        <Button
          class="action"
          aria-label="Закрыть"
          title="Закрыть"
          @click="props.updatePanel({ visibility: 'closed' })"
        >
          ×
        </Button>
      </header>
      <PanelSettings
        v-show="settingsOpen"
        id="panel-settings"
        v-model:encrypted="encrypted"
        :context="context"
        :selection="selection"
        :mode="mode"
        @select="emit('select', $event)"
        @context-change="emit('contextChange', $event)"
      />
      <p v-if="error" class="panel-error" role="alert">{{ error }}</p>
      <WorkspaceFrame
        :key="String(encrypted)"
        :encrypted="encrypted"
        :palette="palette"
        :context="context"
        :activation="activation"
        :capture-copies="captureCopies"
        :set-capture-copies="setCaptureCopies"
      />
      <button
        class="resize-width"
        :class="panel.position.side"
        aria-label="Изменить ширину"
        title="Изменить ширину мышью или стрелками"
        @pointerdown="start($event, 'width')"
        @keydown="keyboard($event, 'width')"
      ></button>
      <button
        class="resize-height"
        aria-label="Изменить высоту"
        title="Изменить высоту мышью или стрелками вверх и вниз"
        @pointerdown="start($event, 'height')"
        @keydown="keyboard($event, 'height')"
      ></button>
    </template>
  </aside>
</template>
