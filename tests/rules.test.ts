import { test, expect } from 'claude-code/testing'
import { rollCost, costTotal, usageAction, alphaAlive, isProgress, stopDecision, needsHandover, summaryLine, GATE_TEXT } from '../hooks/lib/rules'
import { newPack } from '../hooks/lib/runs'
import type { PackFile, AlphaFile } from '../hooks/lib/types'

const pack = (o: Partial<PackFile> = {}): PackFile => newPack('p', o)
const live = { alphaAlive: true, paused: false }
const alpha = (five: number | null, week: number | null): AlphaFile => ({
  sessionName: 'a', heartbeat: '', contextPct: null, usage: { fiveHour: five, week, resetsAt: null }, paused: null,
})

test('usageAction', async () => {
  expect(usageAction(null, null)).toBe('ok')
  expect(usageAction(84.9, 10)).toBe('ok')
  expect(usageAction(85, 10)).toBe('no-new')
  expect(usageAction(95, 10)).toBe('pause')
  expect(usageAction(50, 98)).toBe('pause')
})

test('alphaAlive', async () => {
  const now = Date.parse('2026-01-01T00:10:00Z')
  expect(alphaAlive(null, now)).toBe(false)
  expect(alphaAlive(new Date(now - 179_000).toISOString(), now)).toBe(true)
  expect(alphaAlive(new Date(now - 181_000).toISOString(), now)).toBe(false)
})

test('isProgress', async () => {
  for (const t of ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell', 'Agent', 'Task', 'WebFetch', 'WebSearch', 'Read', 'Grep', 'Glob', 'mcp__x__y']) expect(isProgress(t)).toBe(true)
  for (const t of ['TodoWrite', 'Skill', 'ToolSearch']) expect(isProgress(t)).toBe(false)
})

test('stopDecision', async () => {
  expect(stopDecision(pack(), live)).toEqual({ kind: 'block', reason: expect.stringContaining(GATE_TEXT) })
  for (const status of ['waiting', 'review', 'approved'] as const)
    expect(stopDecision(pack({ status }), live)).toEqual({ kind: 'release', markStuck: false })
  expect(stopDecision(pack({ status: 'handover' }), live)).toEqual({ kind: 'release', markStuck: false })
  expect(stopDecision(pack({ status: 'pups' }), live)).toEqual({ kind: 'block', reason: expect.stringContaining(GATE_TEXT) }) // running pups are checked live in onStop
  expect(stopDecision(pack({ status: 'planned' }), live)).toEqual({ kind: 'block', reason: expect.stringContaining(GATE_TEXT) }) // like working
  expect(stopDecision(pack(), { ...live, paused: true })).toEqual({ kind: 'release', markStuck: false })
  expect(stopDecision(pack(), { ...live, alphaAlive: false })).toEqual({ kind: 'release', markStuck: false })
  expect(stopDecision(pack({ userStop: true }), live)).toEqual({ kind: 'release', markStuck: false })
  expect(stopDecision(pack({ blocksInRow: 3, progressSinceBlock: false }), live)).toEqual({ kind: 'release', markStuck: true })
  expect(stopDecision(pack({ blocksInRow: 3, progressSinceBlock: true }), live)).toEqual({ kind: 'block', reason: expect.stringContaining(GATE_TEXT) })
})

test('needsHandover', async () => {
  expect(needsHandover(39.9)).toBe(false)
  expect(needsHandover(40)).toBe(true)
  expect(needsHandover(null)).toBe(false)
})

test('summaryLine', async () => {
  const ps = [pack(), pack({ status: 'stuck' }), pack()]
  expect(summaryLine(ps, alpha(62, 41))).toBe('3 packs · 1 needs you · 5h 62% · week 41%')
  expect(summaryLine(ps, alpha(null, null))).toBe('3 packs · 1 needs you · usage –')
  expect(summaryLine(ps, null)).toBe('3 packs · 1 needs you · usage –')
  expect(summaryLine([...ps, { ...ps[0]!, status: 'waiting', question: 'which db?' } as any], null)).toBe('4 packs · 1 needs you · usage –') // still the alpha's
  expect(summaryLine([...ps, { ...ps[0]!, status: 'waiting', question: 'x', forUser: 'which db?' } as any, { ...ps[0]!, status: 'waiting', taste: 'asked' } as any], null)).toBe('5 packs · 3 need you · usage –')
})

test('rollCost: first reading starts before at 0', () => expect(rollCost(undefined, 1.5, 's1')).toEqual({ usd: 1.5, before: 0, session: 's1' }))
test('rollCost: same session keeps before and takes the new usd', () =>
  expect(rollCost({ usd: 1, before: 2, session: 's1' }, 1.4, 's1')).toEqual({ usd: 1.4, before: 2, session: 's1' }))
test('rollCost: another session adds the old usd to before', () =>
  expect(rollCost({ usd: 1, before: 2, session: 's0' }, 0.1, 's1')).toEqual({ usd: 0.1, before: 3, session: 's1' }))
test('rollCost: a cost without session is adopted without adding', () =>
  expect(rollCost({ usd: 4 }, 4.2, 's1')).toEqual({ usd: 4.2, before: 0, session: 's1' }))
test('costTotal: before plus usd; null when nothing is known', () => {
  expect(costTotal({ usd: 1.2, before: 0.8 })).toBe(2)
  expect(costTotal({ usd: null, before: 2 })).toBe(2)
  expect(costTotal({ usd: null })).toBe(null)
  expect(costTotal(undefined)).toBe(null)
})
