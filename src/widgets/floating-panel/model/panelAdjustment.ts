import {
  clamp,
  fromPoint,
  MAX_WIDTH,
  MIN_HEIGHT,
  MIN_WIDTH,
  type Panel,
  type Position,
} from '@entities/panel'

export type GestureKind = 'move' | 'width' | 'height'
export type Delta = readonly [number, number]
export type Size = { width: number; height: number }
export type PanelRect = Pick<
  DOMRectReadOnly,
  'left' | 'top' | 'bottom' | 'width' | 'height'
>

export function panelAdjustment(
  kind: GestureKind,
  rect: PanelRect,
  [dx, dy]: Delta,
  position: Position,
  viewport: Size,
): Partial<Panel> | undefined {
  if (kind === 'width') {
    if (!dx) return
    const sign = position.side === 'right' ? -1 : 1
    return { width: clamp(rect.width + sign * dx, MAX_WIDTH, MIN_WIDTH) }
  }
  if (kind === 'height') {
    if (!dy) return
    let limit: number
    let scale: number
    if (position.vertical === 'center') {
      limit = viewport.height
      scale = 2
    } else if (position.vertical === 'bottom') {
      limit = rect.bottom
      scale = -1
    } else {
      limit = viewport.height - rect.top
      scale = 1
    }
    if (limit < MIN_HEIGHT) return
    return { height: clamp(rect.height + scale * dy, limit, MIN_HEIGHT) }
  }
  return {
    position: fromPoint(
      rect.left + dx,
      rect.top + dy,
      rect.width,
      rect.height,
      viewport.width,
      viewport.height,
    ),
  }
}
