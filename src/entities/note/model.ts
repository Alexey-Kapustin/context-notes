import { z } from 'zod'

export const noteIdSchema = z
  .string()
  .min(1)
  .refine((id) => id.trim() === id)
const fields = {
  title: z.string(),
  content: z.string(),
  tags: z
    .array(z.string().trim().min(1))
    .transform((tags) => [...new Set(tags)]),
  isFavorite: z.boolean(),
}
export const notePatchSchema = z.strictObject(fields).partial()
export type NotePatch = z.input<typeof notePatchSchema>

export const noteSchema = z
  .strictObject({
    id: noteIdSchema,
    contextId: noteIdSchema,
    ...fields,
    createdAt: z.int().nonnegative(),
    updatedAt: z.int().nonnegative(),
  })
  .refine((note) => note.updatedAt >= note.createdAt, {
    path: ['updatedAt'],
    message: 'Дата изменения раньше даты создания',
  })
export type Note = z.output<typeof noteSchema>
