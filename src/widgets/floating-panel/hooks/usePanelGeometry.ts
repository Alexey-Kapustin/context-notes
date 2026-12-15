import { computed, onMounted, onUnmounted, ref, type Ref } from 'vue'
import { placement, type Panel } from '@entities/panel'
import {
  panelAdjustment,
  type Delta,
  type GestureKind,
  type PanelRect,
  type Size,
} from '@widgets/floating-panel/model/panelAdjustment'

const KEYBOARD_STEP = 16
const ARROW_DELTAS = new Map<string, Delta>([
  ['ArrowLeft', [-KEYBOARD_STEP, 0]],
  ['ArrowRight', [KEYBOARD_STEP, 0]],
  ['ArrowUp', [0, -KEYBOARD_STEP]],
  ['ArrowDown', [0, KEYBOARD_STEP]],
])

function viewportSize(): Size {
  return { width: innerWidth, height: innerHeight }
}

export function usePanelGeometry(
  box: Readonly<Ref<HTMLElement | null>>,
  readPanel: () => Panel,
  updatePanel: (patch: Partial<Panel>) => Promise<void>,
) {
  const viewport = ref(viewportSize())
  const measured = ref<Size>({ width: 0, height: 0 })
  const preview = ref<Partial<Panel>>()
  const panel = computed(() => ({ ...readPanel(), ...preview.value }))
  const open = computed(() => panel.value.visibility === 'open')
  const height = computed(() => (open.value ? panel.value.height : undefined))
  const resizeFromTop = computed(
    () => panel.value.position.vertical === 'bottom',
  )
  const coords = computed(() =>
    placement(
      panel.value.position,
      open.value
        ? Math.min(panel.value.width, viewport.value.width)
        : measured.value.width,
      height.value === undefined
        ? measured.value.height
        : Math.min(height.value, viewport.value.height),
      viewport.value.width,
      viewport.value.height,
    ),
  )

  let observer: ResizeObserver | undefined
  let frame = 0
  let latest: PointerEvent | undefined
  let revision = 0
  let gesture:
    | { id: number; kind: GestureKind; x: number; y: number; rect: PanelRect }
    | undefined

  function resizeViewport() {
    viewport.value = viewportSize()
  }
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
    observer?.disconnect()
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', resizeViewport)
  })

  function start(event: PointerEvent, kind: GestureKind) {
    const target = event.currentTarget
    if (
      event.button !== 0 ||
      !box.value ||
      gesture ||
      !(target instanceof HTMLElement)
    )
      return
    target.setPointerCapture(event.pointerId)
    revision++
    gesture = {
      id: event.pointerId,
      kind,
      x: event.clientX,
      y: event.clientY,
      rect: box.value.getBoundingClientRect(),
    }
  }
  function pointerAdjustment(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return
    const { kind, rect, x, y } = gesture
    return panelAdjustment(
      kind,
      rect,
      [event.clientX - x, event.clientY - y],
      panel.value.position,
      viewport.value,
    )
  }
  function move(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return
    latest = event
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      if (latest) preview.value = pointerAdjustment(latest)
    })
  }
  function end(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return
    cancelAnimationFrame(frame)
    frame = 0
    latest = undefined
    const moved = gesture.x !== event.clientX || gesture.y !== event.clientY
    const patch =
      moved && event.type === 'pointerup' ? pointerAdjustment(event) : undefined
    gesture = undefined
    preview.value = patch
    if (!patch) return
    const completed = revision
    void updatePanel(patch).finally(() => {
      if (completed === revision) preview.value = undefined
    })
  }
  function keyboard(event: KeyboardEvent, kind: GestureKind = 'move') {
    const delta = ARROW_DELTAS.get(event.key)
    if (!delta || !box.value) return
    const patch = panelAdjustment(
      kind,
      box.value.getBoundingClientRect(),
      delta,
      panel.value.position,
      viewport.value,
    )
    if (!patch) return
    event.preventDefault()
    void updatePanel(patch)
  }

  return {
    panel,
    open,
    height,
    resizeFromTop,
    coords,
    start,
    move,
    end,
    keyboard,
  }
}
