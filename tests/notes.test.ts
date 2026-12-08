import { expect, test } from 'vitest'
import { ZodError } from 'zod'
import {
  resolveContext,
  defaultSelection,
  defaultRules,
  type ContextType,
} from '../src/entities/context'
import {
  createNoteContext,
  noteContextSchema,
} from '../src/entities/context/note-context'
import { createNotesService } from '../src/features/manage-notes'
import { MemoryNoteRepository } from '../src/infrastructure/repositories/memory-note-repository'

function scope(type: ContextType) {
  return resolveContext('https://work.example/project/?utm_source=test', {
    ...defaultSelection,
    type,
    group: 'Проект',
  })
}
function setup() {
  let id = 0
  const repository = new MemoryNoteRepository()
  return {
    repository,
    notes: createNotesService(
      repository,
      () => 1234,
      () => String(++id),
    ),
  }
}

test.each(['page', 'domain', 'global', 'custom'] as const)(
  'materializes a %s resolver result',
  async (type) => {
    const { repository, notes } = setup()
    const ctx = scope(type)
    const note = await notes.create(ctx)
    const fields = {
      page: { url: 'https://work.example/project' },
      domain: { domain: 'work.example' },
      custom: { name: 'Проект' },
      global: {},
    }
    expect(await repository.getContext(note.contextId)).toEqual({
      id: ctx.id,
      type,
      ...fields[type],
      createdAt: 1234,
    })
    expect(note).toMatchObject({
      title: '',
      content: '',
      isFavorite: false,
      tags: [],
      createdAt: 1234,
      updatedAt: 1234,
    })
  },
)

test.each(['https://host.test:80', 'http://host.test:443'])(
  'supports protocol-independent resolver keys for %s',
  (url) => {
    const ctx = resolveContext(url, {
      ...defaultSelection,
      rules: { ...defaultRules, includeProtocol: false },
    })
    expect(createNoteContext(ctx, 1)).toMatchObject({ url: ctx.label })
  },
)

test('CRUD keeps contexts isolated and preserves rich text verbatim', async () => {
  const { notes } = setup()
  const page = scope('page'),
    domain = scope('domain')
  const note = await notes.create(page, {
    title: 'Задача',
    content: '  <p>Текст</p>\n',
    tags: [' работа ', 'работа'],
  })
  const other = await notes.create(domain)
  const updated = await notes.update(note.id, { isFavorite: true })
  expect(updated).toEqual({
    ...note,
    tags: ['работа'],
    content: '  <p>Текст</p>\n',
    isFavorite: true,
    updatedAt: 1235,
  })
  expect(await notes.getByContext(page.id)).toEqual([updated])
  expect(await notes.getById(note.id)).toEqual(updated)
  await notes.delete(note.id)
  await notes.delete(note.id)
  expect(await notes.getById(note.id)).toBeNull()
  expect(await notes.getByContext(page.id)).toEqual([])
  expect(await notes.getByContext(domain.id)).toEqual([other])
})

test('rejects invalid writes without altering stored records', async () => {
  const { notes, repository } = setup()
  const ctx = scope('page')
  await expect(
    notes.create({ ...ctx, id: 'domain:test' }),
  ).rejects.toBeInstanceOf(ZodError)
  expect(await repository.getContext(ctx.id)).toBeNull()
  const note = await notes.create(ctx)
  for (const patch of [
    { tags: ['  '] },
    { isFavorite: 'yes' },
    { contextId: 'global' },
    { updatedAt: 0 },
    { title: null },
  ]) {
    await expect(
      notes.update(
        note.id,
        Object.assign({}, patch) as Parameters<typeof notes.update>[1],
      ),
    ).rejects.toBeInstanceOf(ZodError)
  }
  expect(await notes.getById(note.id)).toEqual(note)
  await expect(notes.update('missing', { title: 'x' })).rejects.toMatchObject({
    code: 'not-found',
  })
  expect(
    noteContextSchema.safeParse({
      type: 'domain',
      domain: 'host.test/path',
      id: 'domain:host.test/path',
      createdAt: 0,
    }).success,
  ).toBe(false)
})

test('duplicate insertion cannot overwrite notes or create an unrelated context', async () => {
  const { notes, repository } = setup()
  const first = await notes.create(scope('page'))
  const another = createNoteContext(scope('global'), 999)
  await expect(
    repository.create({ ...first, contextId: another.id }, another),
  ).rejects.toMatchObject({ code: 'conflict' })
  expect(await repository.getContext(another.id)).toBeNull()
  expect(await notes.getById(first.id)).toEqual(first)
})

test('keeps the first context creation time and isolates arrays from callers', async () => {
  let time = 10
  const repository = new MemoryNoteRepository()
  const notes = createNotesService(repository, () => time++)
  const ctx = scope('custom')
  const first = await notes.create(ctx, { tags: ['original'] })
  await notes.create(ctx)
  first.tags.push('changed')
  const listed = await notes.getByContext(ctx.id)
  listed[0]!.tags.pop()
  expect((await notes.getById(first.id))!.tags).toEqual(['original'])
  expect((await repository.getContext(ctx.id))!.createdAt).toBe(10)
})

test('only one concurrent edit wins and a stale editor receives a conflict', async () => {
  const { notes } = setup()
  const note = await notes.create(scope('global'))
  const attempts = await Promise.allSettled([
    notes.update(note.id, { title: 'one' }),
    notes.update(note.id, { title: 'two' }),
  ])
  expect(
    attempts.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1)
  expect(attempts.find((result) => result.status === 'rejected')).toMatchObject(
    { reason: { code: 'conflict' } },
  )
  await expect(
    notes.update(note.id, { title: 'stale' }, note.updatedAt),
  ).rejects.toMatchObject({ code: 'conflict' })
})
