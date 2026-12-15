import type { ResolvedContext } from '@entities/context'
import type { Note, NotePatch } from '@entities/note'
export const NOTES_PORT = 'context-notes/workspace'
export const OPEN_NOTES_PORT = 'context-notes/open-notes'
export const FLUSH_OPEN_NOTES = 'context-notes/flush-open-notes'
export const OPEN_SECURITY = 'context-notes/open-security'
export interface CopyCaptureState {
  type: 'capture-copies'
  enabled: boolean
  saving: boolean
}
export type Command =
  | { op: 'list'; context: ResolvedContext }
  | { op: 'create'; context: ResolvedContext }
  | { op: 'edit'; id: string; patch: NotePatch }
  | { op: 'delete' | 'flush'; id: string }
  | { op: 'lock' }
export interface Request {
  seq: number
  command: Command
}
export type Event =
  | { type: 'activated' }
  | { type: 'session'; unlocked: boolean }
  | { type: 'context'; context: ResolvedContext }
  | { type: 'reply'; seq: number; notes?: Note[]; error?: string }
  | {
      type: 'save'
      handle: string
      status: 'saving' | 'saved' | 'error'
      updatedAt: number
      copyTitle?: string
      error?: string
    }
