import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

test('the packaged MV3 popup loads local JavaScript and CSS', () => {
  const dist = resolve('dist')
  const manifest = JSON.parse(
    readFileSync(resolve(dist, 'manifest.json'), 'utf8'),
  )
  expect(manifest.manifest_version).toBe(3)
  const html = readFileSync(
    resolve(dist, manifest.action.default_popup),
    'utf8',
  )
  const resources = Array.from(
    html.matchAll(/(?:src|href)="([^"]+)"/g),
    (match) => match[1]!,
  )
  expect(resources.some((file) => file.endsWith('.js'))).toBe(true)
  expect(resources.some((file) => file.endsWith('.css'))).toBe(true)
  for (const file of resources) {
    expect(existsSync(resolve(dist, file.replace(/^\//, '')))).toBe(true)
  }
})

test('the package includes its module worker and content scripts', () => {
  const dist = resolve('dist')
  const manifest = JSON.parse(
    readFileSync(resolve(dist, 'manifest.json'), 'utf8'),
  )
  expect(manifest.background.type).toBe('module')
  expect(existsSync(resolve(dist, manifest.background.service_worker))).toBe(
    true,
  )
  expect(manifest.permissions).toEqual(['storage', 'offscreen'])
  expect(manifest.optional_permissions).toEqual(['clipboardRead'])
  expect(manifest.content_scripts[0].matches).toEqual([
    'http://*/*',
    'https://*/*',
  ])
  for (const file of manifest.content_scripts[0].js)
    expect(existsSync(resolve(dist, file))).toBe(true)
})

test('the clipboard reader is bundled as a private extension page', () => {
  const dist = resolve('dist')
  const manifest = JSON.parse(
    readFileSync(resolve(dist, 'manifest.json'), 'utf8'),
  )
  const html = readFileSync(resolve(dist, 'clipboard.html'), 'utf8')
  const bundle = html.match(/<script[^>]+src="\/?([^"]+)"/)?.[1]
  expect(bundle).toBeTruthy()
  expect(existsSync(resolve(dist, bundle!))).toBe(true)
  for (const entry of manifest.web_accessible_resources)
    expect(entry.resources).not.toContain('clipboard.html')
})

test('security is a bundled extension tab outside the web accessible resources', () => {
  const manifest = JSON.parse(
    readFileSync(resolve('dist/manifest.json'), 'utf8'),
  )
  expect(manifest.options_ui).toEqual({
    page: 'security.html',
    open_in_tab: true,
  })
  const html = readFileSync(resolve('dist', manifest.options_ui.page), 'utf8')
  const bundle = html.match(/<script[^>]+src="\/?([^"]+)"/)?.[1]
  expect(bundle).toBeTruthy()
  expect(existsSync(resolve('dist', bundle!))).toBe(true)
  for (const entry of manifest.web_accessible_resources) {
    expect(entry.resources).not.toContain('security.html')
    expect(entry.resources).not.toContain(bundle)
  }
})
