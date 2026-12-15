import { z } from 'zod'
import { validGroup, type ResolvedContext } from '@entities/context/index'

function isPageAddress(address: string): boolean {
  try {
    const relative = address.startsWith('//')
    const url = new URL(relative ? 'http:' + address : address)
    const authority = address.match(/^(?:https?:)?\/\/([^/]+)\//)?.[1]
    return (
      !url.username &&
      !url.password &&
      (authority === url.host ||
        (relative && authority === url.hostname + ':80'))
    )
  } catch {
    return false
  }
}
function isDomain(domain: string): boolean {
  try {
    return new URL('https://' + domain).hostname === domain && domain.length > 0
  } catch {
    return false
  }
}

const base = { id: z.string(), createdAt: z.int().nonnegative() }
export const noteContextSchema = z
  .discriminatedUnion('type', [
    z.strictObject({
      ...base,
      type: z.literal('page'),
      url: z.string().refine(isPageAddress),
    }),
    z.strictObject({
      ...base,
      type: z.literal('domain'),
      domain: z.string().refine(isDomain),
    }),
    z.strictObject({ ...base, type: z.literal('global') }),
    z.strictObject({
      ...base,
      type: z.literal('custom'),
      name: z.string().refine(validGroup),
    }),
  ])
  .refine(
    (ctx) => {
      switch (ctx.type) {
        case 'global':
          return ctx.id === 'global'
        case 'page':
          return ctx.id === 'page:' + ctx.url
        case 'domain':
          return ctx.id === 'domain:' + ctx.domain
        case 'custom':
          return ctx.id === 'custom:' + ctx.name
      }
    },
    { message: 'Идентификатор не соответствует контексту', path: ['id'] },
  )
export type NoteContext = z.infer<typeof noteContextSchema>

export function createNoteContext(
  resolved: ResolvedContext,
  createdAt: number,
): NoteContext {
  const { id, type, label } = resolved
  const fields = {
    page: { url: label },
    domain: { domain: label },
    global: {},
    custom: { name: label },
  }
  return noteContextSchema.parse({ id, type, createdAt, ...fields[type] })
}
