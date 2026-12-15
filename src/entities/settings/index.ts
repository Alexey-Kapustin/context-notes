import { z } from 'zod'
import {
  initialPanel,
  MAX_WIDTH,
  MIN_HEIGHT,
  MIN_WIDTH,
  type Panel,
  type TabPanel,
} from '@entities/panel'
import { defaultSelection, groupName, validGroup } from '@entities/context'

import {
  defaultPalette,
  palettes,
  type Palette,
} from '@entities/settings/palettes'
export type { Palette } from '@entities/settings/palettes'
export const preferencesSchema = z
  .strictObject({
    palette: z.enum(Object.keys(palettes) as Palette[]).default(defaultPalette),
    theme: z.enum(['system', 'light', 'dark']),
    idleMinutes: z.int().min(1).max(240),
    width: z.int().min(MIN_WIDTH).max(MAX_WIDTH),
    side: z.enum(['left', 'right']),
    defaultContext: z.enum(['page', 'domain', 'global', 'custom']),
    defaultGroup: z.string().transform(groupName).default(''),
    captureCopies: z.boolean().default(false),
  })
  .refine((p) => p.defaultContext !== 'custom' || validGroup(p.defaultGroup), {
    message: 'Введите название группы.',
  })
export type Preferences = z.infer<typeof preferencesSchema>
export type Theme = Preferences['theme']
export const defaults: Preferences = {
  palette: defaultPalette,
  theme: 'system',
  idleMinutes: 15,
  width: initialPanel.width,
  side: 'right',
  defaultContext: 'page',
  defaultGroup: '',
  captureCopies: false,
}
export function panelDefaults(p: Preferences): TabPanel {
  return {
    ...initialPanel,
    width: p.width,
    position: { ...initialPanel.position, side: p.side },
    ...(p.defaultContext === 'page'
      ? {}
      : {
          context: {
            ...defaultSelection,
            type: p.defaultContext,
            group: p.defaultGroup,
          },
        }),
  }
}
const panelSchema = z.strictObject({
  width: z.number().min(MIN_WIDTH).max(MAX_WIDTH),
  height: z.number().min(MIN_HEIGHT).optional(),
  visibility: z.enum(['open', 'collapsed', 'closed']),
  position: z.strictObject({
    side: z.enum(['left', 'right']),
    vertical: z.enum(['top', 'center', 'bottom']),
    offsetX: z.number().nonnegative(),
    offsetY: z.number().nonnegative(),
  }),
})
export const sharedSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('pinned'), panel: panelSchema }),
  z.strictObject({ mode: z.enum(['context', 'global']) }),
])
export type Shared =
  { mode: 'pinned'; panel: Panel } | { mode: 'context' | 'global' }
