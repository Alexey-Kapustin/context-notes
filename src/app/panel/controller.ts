import {
  defaultSelection,
  resolveContext,
  type ContextSelection,
} from '@entities/context'
import { computed, ref } from 'vue'
import { initialPanel, type Mode, type Panel } from '@entities/panel'
import { defaultPalette } from '@entities/settings/palettes'
import { panelStorage } from '@infrastructure/browser/panel'
import type {
  PanelCommand,
  PanelSnapshot,
} from '@infrastructure/messaging/panel-sync'

export function createPanelController(storage = panelStorage) {
  const snapshot = ref<PanelSnapshot>({
    captureCopies: false,
    palette: defaultPalette,
    theme: 'system',
    panel: initialPanel,
    tab: initialPanel,
    mode: 'context',
  })
  const ready = ref(false),
    page = ref(location.href),
    error = ref(''),
    activation = ref(0)
  const state = computed(() => snapshot.value.panel)
  const mode = computed(() => snapshot.value.mode)
  const selection = computed(
    () => snapshot.value.tab.context ?? defaultSelection,
  )
  const context = computed(() =>
    resolveContext(
      page.value,
      mode.value === 'global'
        ? { ...selection.value, type: 'global' }
        : selection.value,
    ),
  )
  let pending = Promise.resolve()
  function dispatch(command: PanelCommand) {
    pending = pending
      .then(async () => {
        snapshot.value = await storage.apply(command)
        error.value = ''
      })
      .catch((cause: unknown) => {
        error.value =
          command.kind === 'capture-copies' && cause instanceof Error
            ? cause.message
            : 'Не удалось синхронизировать настройки панели.'
      })
      .finally(() => {
        ready.value = true
      })
    return pending
  }
  const restore = () => dispatch({ kind: 'read' })
  function refreshPage() {
    page.value = location.href
  }
  async function refresh(activated: boolean) {
    refreshPage()
    await restore()
    if (activated) activation.value++
  }
  storage.watch((activated) => {
    void refresh(activated)
  })
  const initialized = restore()
  function select(mode: Mode) {
    return dispatch({ kind: 'mode', mode })
  }
  function update(patch: Partial<Panel>) {
    return dispatch({ kind: 'patch', pinned: mode.value === 'pinned', patch })
  }
  function chooseContext(context: ContextSelection) {
    return dispatch({ kind: 'context', context })
  }
  function setCaptureCopies(enabled: boolean) {
    return dispatch({ kind: 'capture-copies', enabled })
  }
  return {
    state,
    captureCopies: computed(() => snapshot.value.captureCopies),
    setCaptureCopies,
    palette: computed(() => snapshot.value.palette),
    theme: computed(() => snapshot.value.theme),
    mode,
    ready,
    context,
    selection,
    chooseContext,
    error,
    initialized,
    update,
    select,
    refreshPage,
    restore,
    activation,
    refresh,
  }
}
