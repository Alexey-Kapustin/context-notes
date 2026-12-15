import type { Palette, Theme } from '@entities/settings'
import type { ContextSelection } from '@entities/context'
import type { Mode, Panel, TabPanel } from '@entities/panel'

export const PANEL_COMMAND = 'context-notes/panel/command'
export const PREFERENCES_CHANGED = 'context-notes/preferences/changed'
export const PANEL_CHANGED = 'context-notes/panel/changed'
export const TAB_ACTIVATED = 'context-notes/panel/activated'
export type PanelCommand =
  | { kind: 'read' }
  | { kind: 'capture-copies'; enabled: boolean }
  | { kind: 'mode'; mode: Mode }
  | { kind: 'context'; context: ContextSelection }
  | { kind: 'patch'; pinned: boolean; patch: Partial<Panel> }
export interface PanelSnapshot {
  captureCopies: boolean
  palette: Palette
  theme: Theme
  tab: TabPanel
  mode: Mode
  panel: Panel
}
