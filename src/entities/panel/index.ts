import { isSelection, type ContextSelection } from '@entities/context'
export type Mode = 'context' | 'global' | 'pinned'
export type Visibility = 'open' | 'collapsed' | 'closed'
export type Position = {
  side: 'left' | 'right'
  vertical: 'top' | 'bottom' | 'center'
  offsetX: number
  offsetY: number
}
export interface Panel {
  width: number
  height?: number
  visibility: Visibility
  position: Position
}
export interface TabPanel extends Panel {
  context?: ContextSelection
  mode: Exclude<Mode, 'pinned'>
}
export const MIN_WIDTH = 260
export const MAX_WIDTH = 600
export const MIN_HEIGHT = 260
export const initialPanel: TabPanel = {
  width: 340,
  visibility: 'collapsed',
  mode: 'context',
  position: { side: 'right', vertical: 'center', offsetX: 12, offsetY: 0 },
}
export const clamp = (n: number, max: number, min = 0): number =>
  Math.max(min, Math.min(n, max))
export function geometry({
  width,
  height,
  position,
  visibility,
}: Panel): Panel {
  return {
    width,
    ...(height === undefined ? {} : { height }),
    position,
    visibility,
  }
}
export function placement(
  position: Position,
  w: number,
  h: number,
  viewportW: number,
  viewportH: number,
) {
  const x = viewportW - w
  const y = viewportH - h
  let top: number
  if (position.vertical === 'center') top = y / 2
  else if (position.vertical === 'top') top = position.offsetY
  else top = y - position.offsetY

  return {
    left: clamp(
      position.side === 'left' ? position.offsetX : x - position.offsetX,
      x,
    ),
    top: clamp(top, y),
  }
}
export function fromPoint(
  x: number,
  y: number,
  w: number,
  h: number,
  vw: number,
  vh: number,
): Position {
  const left = clamp(x, vw - w)
  const top = clamp(y, vh - h)
  const side = left + w / 2 <= vw / 2 ? 'left' : 'right'
  const vertical = top + h / 2 <= vh / 2 ? 'top' : 'bottom'
  return {
    side,
    vertical,
    offsetX: side === 'left' ? left : clamp(vw - w - left, vw),
    offsetY: vertical === 'top' ? top : clamp(vh - h - top, vh),
  }
}
export function isPanel(value: unknown): value is Panel {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Partial<Panel>
  const pos = p.position
  return (
    typeof p.width === 'number' &&
    Number.isFinite(p.width) &&
    p.width >= MIN_WIDTH &&
    p.width <= MAX_WIDTH &&
    (p.height === undefined ||
      (Number.isFinite(p.height) && p.height >= MIN_HEIGHT)) &&
    (p.visibility === 'open' ||
      p.visibility === 'collapsed' ||
      p.visibility === 'closed') &&
    !!pos &&
    (pos.side === 'left' || pos.side === 'right') &&
    (pos.vertical === 'top' ||
      pos.vertical === 'center' ||
      pos.vertical === 'bottom') &&
    Number.isFinite(pos.offsetX) &&
    pos.offsetX >= 0 &&
    Number.isFinite(pos.offsetY) &&
    pos.offsetY >= 0
  )
}

export function isTabPanel(value: unknown): value is TabPanel {
  return (
    isPanel(value) &&
    (!('context' in value) ||
      value.context === undefined ||
      isSelection(value.context)) &&
    'mode' in value &&
    (value.mode === 'context' || value.mode === 'global')
  )
}
