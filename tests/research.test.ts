import { test, expect } from 'claude-code/testing'
import { sourceGaps, sourcesPath } from '../hooks/lib/research'

const P = 'docs/r/a.sources.json'
const cell = { value: 'v', source: 'https://x.test', date: '2026-11-28' }

test('sourcesPath swaps the extension', () => {
  expect(sourcesPath('docs/r/a.md')).toBe('docs/r/a.sources.json')
  expect(sourcesPath('docs/r/a')).toBe('docs/r/a.sources.json')
})

test('sourceGaps accepts a file that starts with a BOM', () => {
  const doc = JSON.stringify({ items: [{ name: 'A', values: { price: cell } }] })
  expect(sourceGaps('\uFEFF' + doc, ['price'], P)).toEqual([])
})

test('sourceGaps lists every gap', () => {
  const f = ['price', 'license']
  expect(sourceGaps(null, f, P)).toEqual([`sources file missing or not JSON: ${P}`])
  expect(sourceGaps('{oops', f, P)).toEqual([`sources file missing or not JSON: ${P}`])
  expect(sourceGaps('{"items":[]}', f, P)).toEqual(['no items'])
  const items = [
    { name: 'A', values: { price: cell, license: cell } },
    { name: 'B', values: { price: { ...cell, source: ' ' } } },
    { values: { price: { notFound: true }, license: { notFound: true, tried: 'vendor site' } } },
  ]
  expect(sourceGaps(JSON.stringify({ items }), f, P)).toEqual([
    'B: price has no source', 'B: license missing', 'item 3: price not found without what was tried',
  ])
})
