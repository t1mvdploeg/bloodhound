import { test, expect } from 'claude-code/testing'
import { proofCard } from '../hooks/lib/proof'
import { newPack } from '../hooks/lib/runs'

const C = 'c1b2c3d4e5'.repeat(4)
const run: any = { id: 'r1', goal: 'Add export', createdAt: '2026-12-30T10:00:00Z', landed: { a: 'landed, tests green' } }
const card = (packs: any[], verdicts: any = {}, alpha: any = null) => proofCard(run, packs, verdicts, alpha, '2026-12-30T12:00:00Z')
const row = (text: string, name: string) => text.split('\n').find((l) => l.startsWith(`| ${name} |`))!
const build = (name: string, extra: any = {}) => newPack(name, { kind: 'build', status: 'approved', pinned: C, verify: 'npm test', ...extra })
const ok = (tests: any, extra: any = {}) => ({ approved: true, commit: C, round: 1, notes: '', ...(tests ? { tests } : {}), ...extra })

test('proof card: who ran the tests, with exit code and time; what was not tested says so', () => {
  const t = card([build('a'), build('b', { verifyBy: 'alpha' }), build('c', { verify: null }), build('d', { status: 'rejected', pinned: null }), newPack('r', { kind: 'research', status: 'approved' })],
    { a: ok({ by: 'mod', passed: true, exitCode: 0, seconds: 41 }), b: ok({ by: 'alpha', passed: true }), c: ok(null), r: ok(null, { commit: null }) })
  expect(row(t, 'a')).toContain('| c1b2c3d4e5c1 | npm test, exit 0, 41 s, run by the plugin | 0x | landed, tests green |')
  expect(row(t, 'b')).toContain('passed according to the alpha')
  expect(row(t, 'c')).toContain('not tested: no test command')
  expect(row(t, 'd')).toContain('| rejected | - | not tested: npm test |')
  expect(row(t, 'r')).toContain('no code (research)')
  expect(t).toContain('Approved: 4 of 5 packs')
})

test('proof card: rejections, loosened tests and hostile text keep the table whole', () => {
  const t = card([build('a', { verify: 'npm test | tail\nx' })], { a: ok({ by: 'mod', passed: true, exitCode: 0, seconds: 1 }, { rejected: [{ round: 1, notes: 'empty file\n| not | handled <b>' }], loosened: { found: ['t.ts: deleted'], answer: 'feature gone' } }) })
  expect(row(t, 'a').split(/(?<!\\)\|/).length).toBe(9)
  expect(t).toContain('- a, round 1: empty file \\| not \\| handled &lt;b>')
  expect(t).toContain('- a: t.ts: deleted. Answer: feature gone')
})

test('proof card: an unknown cost is unknown, a partly known one says so', () => {
  expect(card([build('a')])).toContain('Cost: unknown')
  expect(card([build('a', { cost: { usd: 1.5, pups: 0, running: 0, models: [] } }), build('b')])).toContain('Cost: $1.50, not every session is known, of which the alpha unknown')
})

test('proof card: a pack whose tests were not compared is named', () => {
  const v = (compared: any) => ok({ by: 'mod', passed: true, exitCode: 0, seconds: 1 }, { compared })
  const t = card([build('a'), build('b'), build('c')], { a: v('registered'), b: v(false), c: v('pack file') })
  expect(t).toContain('Not compared with the start commit, so a removed or skipped test would not show: b.')
  expect(t).toContain('so not verified: c.')
})

test('proof card: approved is what the verdict says, not the file of the pack', () => {
  const t = card([build('a'), build('b', { pinned: 'd'.repeat(40) }), build('c')], { b: ok(null), c: ok(null) })
  expect(t).toContain('Approved: 1 of 3 packs')
  expect(row(t, 'a')).toContain('approved in its own file, no matching verdict')
  expect(row(t, 'b')).toContain('no matching verdict')
})
