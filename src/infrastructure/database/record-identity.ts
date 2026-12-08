export const noteIdentity = (id: string, contextKey: string): string[] => [
  'notes',
  id,
  contextKey,
]

export const contextIdentity = (id: string): string[] => ['contexts', id]
