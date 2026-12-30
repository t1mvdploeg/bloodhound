import { test, expect } from 'claude-code/testing'
import { FRESH, readUnleash, settle, stintHolds, stintStep, workedLine, type Stint } from '../hooks/lib/stint'
import { onGoOn, onResume, onStart, startPack, tick } from '../hooks/lib/alpha'
import { newPack } from '../hooks/lib/runs'
import { QUESTIONS } from '../hooks/lib/intake'

const H = 3_600_000, MAX = 180_000
const EIGHT = { hours: 8, weekCap: 70 }
const at = (h: number, x: Partial<Stint> = {}): Stint => ({ ...FRESH, workedMs: h * H, ...x })
const step = (s: Stint, now: any = {}, u: any = EIGHT) => stintStep(s, { deltaMs: 30_000, paused: false, week: 10, at: 0, weekResetsAt: null, ...now }, u, MAX)

test('stint: asks once after 8 hours of work, holds new packs, and goes on after an hour without an answer', () => {
  expect(step(at(7)).notices).toEqual([])
  const a = step(at(8))
  expect(a.notices[0]).toContain('8 hours of work are up')
  expect(stintHolds(a.next)).toContain('wait for the answer')
  expect(step(a.next).notices).toEqual([])
  const b = step({ ...a.next, workedMs: a.next.workedMs + H })
  expect(b.notices[0]).toContain('goes on, as agreed')
  expect(b.log.length).toBe(1)
  expect(stintHolds(b.next)).toBe(null)
  expect(step({ ...b.next, workedMs: b.next.workedMs + 7 * H }).notices).toEqual([])
  expect(step({ ...b.next, workedMs: b.next.workedMs + 8 * H }).notices.length).toBe(1)
})

test('stint: a pause, a gap longer than a heartbeat and a clock set back are no work', () => {
  for (const now of [{ paused: true }, { deltaMs: 5 * H }, { deltaMs: -5 }, { deltaMs: NaN }]) expect(step(at(1), now).next.workedMs).toBe(H)
  expect(step(at(1)).next.workedMs).toBe(H + 30_000)
})

test('stint: no limit in time never asks; the weekly share still holds', () => {
  const u = { hours: null, weekCap: 70 }
  expect(step(at(100), {}, u).notices).toEqual([])
  expect(step(at(100), { week: 70 }, u).next.ended).toBe('week')
})

test('stint: the weekly share stops new packs, also after an hour; the reset asks once and starts nothing by itself', () => {
  const w = step(at(8, { askedAtMs: 8 * H }), { week: 71 })
  expect(w.notices).toEqual([expect.stringContaining('71%')])
  expect(step({ ...w.next, workedMs: 20 * H }, { week: 71 }).notices).toEqual([])
  expect(step(w.next, { week: 66 }).notices).toEqual([]) // an older reading, no new week
  expect(step(w.next, { week: null }).notices).toEqual([])
  const r = step(w.next, { week: 1 })
  expect(r.notices[0]).toContain('has reset')
  const later = step({ ...r.next, workedMs: 40 * H }, { week: 2 })
  expect([later.notices, later.next.ended]).toEqual([[], 'week'])
  expect(stintHolds(later.next)).toContain('go_on')
})

test('stint: an answer is settled once; yes opens a new 8 hours, no ends it', () => {
  const asked = at(8, { askedAtMs: 8 * H })
  const yes = settle(asked, { ...EIGHT, answer: { at: 't1', go: true } })
  expect([yes.fromMs, yes.askedAtMs, yes.ended]).toEqual([8 * H, null, null])
  const again = { ...yes, workedMs: 17 * H, askedAtMs: 16 * H }
  expect(settle(again, { ...EIGHT, answer: { at: 't1', go: true } })).toEqual(again)
  expect(stintHolds(settle(asked, { ...EIGHT, answer: { at: 't2', go: false } }))).toContain('deliver')
})

test('stint: a broken setting does not switch the clock off', () => {
  expect(readUnleash({ hours: 'x', weekCap: NaN })).toEqual({ hours: 8, weekCap: 70 })
  expect(readUnleash({ hours: null, weekCap: 500 })).toEqual({ hours: null, weekCap: 70 })
  expect(readUnleash(undefined)).toBe(null)
  expect([workedLine(at(6.5), EIGHT), workedLine(at(26), { hours: null, weekCap: 70 })]).toEqual(['6.5 of 8 h', '26 h, no limit'])
})

const ROOT = '/h/.claude/bloodhound', DIR = `${ROOT}/runs/r1`
const setup = (o: { resets?: string; unleash?: any; stint?: any; week?: number; pack?: any } = {}) => {
  let now = Date.parse('2026-12-30T12:00:00Z')
  const iso = () => new Date(now).toISOString()
  const files: Record<string, string> = {
    [`${ROOT}/current`]: 'r1',
    [`${DIR}/run.json`]: JSON.stringify({ id: 'r1', goal: 'g', createdAt: iso(), ...(o.unleash ? { unleash: o.unleash } : {}) }),
    [`${DIR}/alpha.json`]: JSON.stringify({ sessionName: 'me', heartbeat: iso(), contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null, ...(o.stint ? { stint: o.stint } : {}) }),
    [`${DIR}/pack/a.json`]: JSON.stringify({ ...newPack('a', { kind: 'research', cwd: '/p/x', status: 'planned' }), ...o.pack }),
  }
  const state: Record<string, any> = { role: { role: 'alpha', run: 'r1', name: null } }, submits: string[] = []
  const $: any = {
    process: { run: async () => ({ exitCode: 1, stdout: '', stderr: '' }) },
    fs: { read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p]! }, write: async (p: string, t: string) => { files[p] = t }, stat: async () => { throw new Error('ENOENT') },
      list: async (d: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1) })) },
    env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
    state: { get: async (r: any) => ({ value: state[r.key] }), set: async (r: any, v: any) => { state[r.key] = v } },
    clock: { now: async () => now, every: () => ({ cancel() {} }) },
    prompt: { submit: async (a: any) => { submits.push(a.text) } }, agent: { list: async () => [] }, tool: { register: async () => {}, check: async () => null },
    ui: { open: async () => ({}), close: async () => {}, notify: async () => {} },
    session: { id: async () => 'me', cwd: async () => '/p', send: async () => {}, usage: async () => ({ rateLimits: [{ kind: 'seven_day', percentUsed: o.week ?? 12, resetsAt: o.resets }], context: { window: 1 } }) },
  }
  const later = async (ms: number) => { now += ms; await tick($) }
  return { $, files, submits, later, stint: () => JSON.parse(files[`${DIR}/alpha.json`]!).stint, run: () => JSON.parse(files[`${DIR}/run.json`]!), log: () => files[`${DIR}/log.md`] ?? '' }
}
const start = (s: any) => startPack(s.$, { pack: 'a', brief: 'x' }) as Promise<any>

test('tick: counts, asks, and the answer of the user opens start_pack at once and survives the next tick', async () => {
  const s = setup({ unleash: EIGHT, stint: at(7.999) })
  await s.later(30_000)
  expect(s.submits.join()).toContain('8 hours of work are up')
  expect(s.log()).toContain('the user is asked')
  expect((await start(s)).deny).toContain('no new pack now')
  expect(((await onGoOn(s.$, { go: true })) as any).result).toContain('goes on')
  expect((await start(s)).deny ?? '').not.toContain('no new pack now')
  await s.later(30_000)
  expect(s.stint().askedAtMs).toBe(null)
  expect(s.log()).toContain('user decision: go on')
})

test('tick: a hunt without a clock keeps none, and go_on refuses there', async () => {
  const s = setup()
  await s.later(30_000)
  expect(s.stint()).toBe(undefined)
  expect(((await onGoOn(s.$, { go: true })) as any).deny).toContain('only an unleash hunt')
})

test('start_pack: a pack that handed over may start again while the clock holds', async () => {
  const s = setup({ unleash: EIGHT, stint: at(8, { askedAtMs: 8 * H }), pack: { status: 'handover' } })
  expect((await start(s)).deny ?? '').not.toContain('no new pack now')
})

test('go_on: above the agreed share only with a higher one; unlimited switches the question off', async () => {
  const s = setup({ unleash: EIGHT, stint: at(3), week: 72 })
  await s.later(30_000)
  expect(s.stint().ended).toBe('week')
  expect(((await onGoOn(s.$, { go: true })) as any).deny).toContain('higher weekCap')
  await onGoOn(s.$, { go: true, unlimited: true, weekCap: 90 })
  await s.later(30_000)
  expect([s.stint().ended, s.run().unleash.hours, s.run().unleash.weekCap]).toEqual([null, null, 90])
})

test('start_run: an unleash without a share starts nothing and says how much of the week is used', async () => {
  const s = setup()
  s.files[`${ROOT}/current`] = ''
  const args = { goal: 'x', mandate: '', criteria: [], decisions: [], answers: Object.fromEntries(Object.keys(QUESTIONS).map((k) => [k, 'a'])) }
  for (const unleash of [{}, { unlimited: false, weekCap: 99 }]) expect(((await onStart(s.$, { ...args, unleash })) as any).deny).toContain('12% of the weekly limit is used now')
  expect(s.files[`${ROOT}/current`]).toBe('')
  const r: any = await onStart(s.$, { ...args, unleash: { unlimited: false, weekCap: 60 } })
  const id = /Run (\S+) started/.exec(r.result)![1]
  expect(JSON.parse(s.files[`${ROOT}/runs/${id}/run.json`]!).unleash).toEqual({ hours: 8, weekCap: 60 })
})

test('stint: the reset is seen by its time, as a waiting hunt gets no new figure; the old figure does not end it again', async () => {
  const s = setup({ unleash: EIGHT, week: 71, resets: '2026-12-31T12:00:00Z' })
  await s.later(30_000)
  expect(s.stint().ended).toBe('week')
  await s.later(12 * H)
  expect(s.submits.join()).not.toContain('has reset')
  await s.later(13 * H)
  expect(s.submits.join()).toContain('has reset')
  expect((await start(s)).deny).toContain('no new pack now')
  expect(((await onGoOn(s.$, { go: true })) as any).result).toContain('goes on')
  await s.later(30_000)
  expect(s.stint().ended).toBe(null)
})

test('start_run: a share that is used already starts nothing', async () => {
  const s = setup({ week: 71 })
  s.files[`${ROOT}/current`] = ''
  const args = { goal: 'x', mandate: '', criteria: [], decisions: [], answers: Object.fromEntries(Object.keys(QUESTIONS).map((k) => [k, 'a'])) }
  expect(((await onStart(s.$, { ...args, unleash: { unlimited: true, weekCap: 60 } })) as any).deny).toContain('71% of the weekly limit')
})

test('resume_run: a fresh alpha hears that it is an unleash hunt and what the clock asked', async () => {
  const s = setup({ unleash: EIGHT, stint: at(8, { askedAtMs: 8 * H }) })
  const r: any = await onResume(s.$, { id: 'r1' })
  expect(r.result).toContain('load the bloodhound:unleash skill')
  expect(r.result).toContain('wait for the answer')
  expect(((await onResume(setup().$, { id: 'r1' })) as any).result).not.toContain('unleash')
})
