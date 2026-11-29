import { test, expect } from 'claude-code/testing'
import { findingGaps, findingsPath, insideDir, MAX_FINDINGS, SEVERITIES } from '../hooks/lib/check'

const P = 'docs/a/bugs.findings.json'
const item = { id: 'F1', title: 't', where: 'a.ts:1', severity: 'high', evidence: 'log', scenario: 's', confirmed: true, confirmNote: 'seen' }
const S = { screens: false }

test('findingsPath swaps the extension', () => {
  expect(findingsPath('docs/a/bugs.md')).toBe('docs/a/bugs.findings.json')
  expect(findingsPath('docs/a/bugs')).toBe('docs/a/bugs.findings.json')
})

test('findingGaps accepts an empty items list with a scope, and a BOM with CRLF', () => {
  expect(findingGaps('{"scope":"login","items":[]}', P, S)).toEqual([])
  const doc = JSON.stringify({ scope: 'login', items: [item] }, null, 2).replace(/\n/g, '\r\n')
  expect(findingGaps('\uFEFF' + doc, P, S)).toEqual([])
  expect(SEVERITIES).toEqual(['low', 'medium', 'high', 'critical'])
})

test('findingGaps lists every gap', () => {
  const miss = `findings file missing or not JSON: ${P}`
  expect(findingGaps(null, P, S)).toEqual([miss])
  expect(findingGaps('{oops', P, S)).toEqual([miss])
  expect(findingGaps('{"scope":" ","items":[]}', P, S)).toEqual(['no scope'])
  const items = [
    { ...item, title: '', where: undefined, evidence: ' ', scenario: 3 },
    { ...item, id: undefined, severity: 'urgent', confirmed: 'yes', confirmNote: '' },
  ]
  expect(findingGaps(JSON.stringify({ scope: 's', items }), P, S)).toEqual([
    'F1: title missing', 'F1: where missing', 'F1: evidence missing', 'F1: scenario missing',
    'item 2: severity must be low, medium, high or critical', 'item 2: confirmed must be true or false', 'item 2: confirmNote missing',
  ])
  const many = Array.from({ length: MAX_FINDINGS + 1 }, (_, n) => ({ ...item, id: `F${n}` }))
  expect(findingGaps(JSON.stringify({ scope: 's', items: many }), P, S)).toEqual(['more than 10 findings: keep the 10 most severe'])
})

test('findingGaps with screens: evidence must look like an image path', () => {
  const items = [
    { ...item, id: 'A', evidence: 'shots/a.PNG' }, { ...item, id: 'B', evidence: 'b.webp' },
    { ...item, id: 'C', evidence: 'c.jpeg' }, { ...item, id: 'D', evidence: 'd.txt' },
  ]
  const raw = JSON.stringify({ scope: 's', items })
  expect(findingGaps(raw, P, { screens: true })).toEqual(['D: evidence is not a screenshot path'])
  expect(findingGaps(raw, P, S)).toEqual([])
})

test('findingGaps: missing or non-list items is a gap', () => {
  expect(findingGaps('{"scope":"x"}', P, S)).toEqual(['items must be a list'])
  expect(findingGaps('{"scope":"x","items":"none"}', P, S)).toEqual(['items must be a list'])
})

test('insideDir', () => {
  expect(insideDir('docs/a/x.md', 'docs/a')).toBe(true)
  expect(insideDir('docs/a/../b/x.md', 'docs/a')).toBe(false)
  expect(insideDir('C:\\p\\docs\\a\\x.md', 'c:/p/docs/a')).toBe(true)
  expect(insideDir('docs/ab/x.md', 'docs/a')).toBe(false)
  expect(insideDir('docs/a', 'docs/a')).toBe(false)
})

test('insideDir refuses paths that climb out, empty dirs and popped roots', () => {
  expect(insideDir('../docs/a/x.md', 'docs/a')).toBe(false)
  expect(insideDir('x/../../docs/a/x.md', 'docs/a')).toBe(false)
  expect(insideDir('docs/../../docs/a/x.md', 'docs/a')).toBe(false)
  expect(insideDir('/etc/passwd', '.')).toBe(false)
  expect(insideDir('/etc/passwd', '')).toBe(false)
  expect(insideDir('C:/../etc/x', 'C:/p')).toBe(false)
  expect(insideDir('//srv/share/../../x/a.md', '//srv/share/a')).toBe(false)
  expect(insideDir('//srv/share/a/x.md', '//srv/share/a')).toBe(true)
  expect(insideDir('/p/docs/a/x.md', '/p/docs/a')).toBe(true)
})
