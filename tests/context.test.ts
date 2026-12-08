import { expect, test } from 'vitest'
import {
  defaultRules,
  defaultSelection,
  groupName,
  isSelection,
  resolveContext,
  type UrlRules,
} from '../src/entities/context'
import { initialPanel, isTabPanel } from '../src/entities/panel'

function page(href: string, overrides: Partial<UrlRules> = {}) {
  return resolveContext(href, {
    ...defaultSelection,
    rules: { ...defaultRules, ...overrides },
  }).id
}

test('normalizes equivalent pages and excludes credentials and tracking parameters', () => {
  expect(
    page(
      'https://user:pass@EXAMPLE.com:443/a/../work///?z=2&UTM_Source=a&fbclid=b&a=1#notes',
    ),
  ).toBe(page('https://example.com/work?a=1&z=2'))
  expect(page('http://example.com/?utm_medium=mail')).toBe(
    'page:http://example.com/',
  )
})

test('preserves significant path, port and repeated parameter values', () => {
  const base = 'https://x.test:8080/a%2Fb?tag=1&tag=2'
  expect(page(base)).toBe('page:' + base)
  for (const other of [
    base.replace(':8080', ''),
    base.replace('%2F', '/'),
    base.replace('1&tag=2', '2&tag=1'),
  ]) {
    expect(page(base)).not.toBe(page(other))
  }
})

test('each page matching rule can be changed independently', () => {
  const url = 'http://x.test/work/?utm_source=mail&id=7#route'
  expect(page(url, { includeHash: true })).toBe(
    'page:http://x.test/work?id=7#route',
  )
  expect(page(url, { includeQuery: false })).toBe('page:http://x.test/work')
  expect(page(url, { stripTracking: false })).toBe(
    'page:http://x.test/work?id=7&utm_source=mail',
  )
  expect(page(url, { trimTrailingSlash: false })).toBe(
    'page:http://x.test/work/?id=7',
  )
  expect(page(url)).not.toBe(page(url.replace('http:', 'https:')))
  expect(page(url, { includeProtocol: false })).toBe(
    page(url.replace('http:', 'https:'), { includeProtocol: false }),
  )
})

test('domain keys use exact hostnames independently of port, path and scheme', () => {
  const domain = (url: string) =>
    resolveContext(url, { ...defaultSelection, type: 'domain' }).id
  expect(domain('http://M.Example.co.uk:81/a')).toBe(
    domain('https://m.example.co.uk/b'),
  )
  expect(domain('https://m.example.co.uk')).not.toBe(
    domain('https://example.co.uk'),
  )
  expect(domain('http://[::1]:8080/a')).toBe('domain:[::1]')
  expect(domain('https://bücher.example')).toBe(
    domain('https://xn--bcher-kva.example'),
  )
})

test('global and explicitly named custom groups have distinct site-independent keys', () => {
  const urls = ['https://a.test/p', 'https://b.test/q']
  const group = {
    ...defaultSelection,
    type: 'custom' as const,
    group: groupName('  Cafe\u0301  '),
  }
  for (const url of urls) {
    expect(resolveContext(url, group)).toEqual({
      id: 'custom:Café',
      type: 'custom',
      label: 'Café',
    })
    expect(
      resolveContext(url, { ...defaultSelection, type: 'global' }).id,
    ).toBe('global')
  }
  expect(resolveContext(urls[0]!, { ...group, group: 'global' }).id).not.toBe(
    'global',
  )
})

test('supports existing tab settings and rejects malformed persisted selections', () => {
  expect(isTabPanel(initialPanel)).toBe(true)
  expect(isTabPanel({ ...initialPanel, context: defaultSelection })).toBe(true)
  for (const patch of [
    { type: 'custom' },
    { type: 'custom', group: ' ' },
    { group: 'X'.repeat(101) },
    { rules: {} },
    { rules: { ...defaultRules, includeHash: 'yes' } },
  ]) {
    expect(isSelection({ ...defaultSelection, ...patch })).toBe(false)
  }
  expect(() => page('chrome://settings')).toThrow()
  expect(() => page('not a URL')).toThrow()
})
