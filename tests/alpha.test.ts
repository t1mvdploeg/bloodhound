import { test, expect } from 'claude-code/testing'
import { tick, onStart, onResume } from '../hooks/lib/alpha'
import { newPack } from '../hooks/lib/runs'

// In-memory `$` (the test `$` has no fs/env/state noun), like pack.test.ts.
const ROOT = '/h/.claude/watchdog'
const DIR = `${ROOT}/runs/r1`
const NOW = Date.parse('2026-11-27T12:00:00Z')
const alphaFile = (o: any = {}) => JSON.stringify({ sessionName: 'sess-new', heartbeat: new Date(NOW - 60_000).toISOString(), contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null, ...o })
const setup = (o: { usage?: any; alpha?: any; packs?: Record<string, any>; role?: boolean; files?: Record<string, string>; now?: number } = {}) => {
  const files: Record<string, string> = { ...o.files }
  if (o.alpha !== null) files[`${DIR}/alpha.json`] = alphaFile(o.alpha)
  for (const [n, p] of Object.entries(o.packs ?? {})) files[`${DIR}/pack/${n}.json`] = JSON.stringify({ ...newPack(n), ...p })
  const submits: string[] = []
  const sent: { to: any; text: string }[] = []
  let st: any = o.role === false ? undefined : { role: 'alpha', run: 'r1', name: null }
  const nowMs = o.now ?? NOW
  const $ = {
    fs: {
      read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string },
      write: async (p: string, t: string) => { files[p] = t },
      list: async (d?: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1) })),
    },
    env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
    state: { get: async () => ({ value: st }), set: async (r: any, v: any) => { if (r.key === 'role') st = v } },
    clock: { now: async () => nowMs, every: () => ({ cancel() {} }) },
    prompt: { submit: async (a: { text: string }) => { submits.push(a.text) } },
    ui: { open: async () => ({}) },
    session: { id: async () => 'sess-new', send: async (a: any) => { sent.push(a) }, usage: async () => o.usage ?? { rateLimits: [], context: { window: 1 } } },
  }
  const alpha = () => JSON.parse(files[`${DIR}/alpha.json`] as string)
  return { $, files, submits, sent, alpha, role: () => st }
}
const rate = (five: number, resetsAt = '2026-11-27T13:00:00Z') => ({ rateLimits: [{ kind: 'five_hour', percentUsed: five, resetsAt }], context: { window: 1 } })

test('tick writes the heartbeat and usage', async () => {
  const s = setup({ usage: { rateLimits: [{ kind: 'five_hour', percentUsed: 50, resetsAt: 'R' }], context: { window: 1, percent: 12 } } })
  await tick(s.$)
  expect(s.alpha().heartbeat).toBe(new Date(NOW).toISOString())
  expect(s.alpha().contextPct).toBe(12)
  expect(s.alpha().usage).toEqual({ fiveHour: 50, week: null, resetsAt: 'R' })
})

test('tick: not alpha, or no alpha.json, does nothing', async () => {
  await tick(setup({ role: false }).$)
  const s = setup({ alpha: null })
  await tick(s.$)
  expect(s.submits).toEqual([])
})

test('tick: five_hour 96 pauses once', async () => {
  const s = setup({ usage: rate(96) })
  await tick(s.$)
  await tick(s.$)
  expect(s.alpha().paused).toEqual({ until: '2026-11-27T13:00:00Z', reason: 'usage at 96%', by: 'five' })
  expect(s.submits).toEqual(['[watchdog] usage at 96%: run paused until 2026-11-27T13:00:00Z. Ping the user once.'])
})

test('tick: empty rateLimits never pauses', async () => {
  const s = setup()
  await tick(s.$)
  expect(s.alpha().paused).toBe(null)
  expect(s.submits).toEqual([])
})

test('tick: resume 2 min after resetsAt messages each working or paused pack once', async () => {
  const s = setup({ alpha: { paused: { until: '2026-11-27T11:00:00Z', reason: 'x' } }, packs: { a: { status: 'paused', sessionId: 'sa' }, b: { status: 'working', sessionId: 'sb' }, c: { status: 'review', sessionId: 'sc' }, d: { status: 'working' } }, now: Date.parse('2026-11-27T11:02:01Z') })
  await tick(s.$)
  s.files[DIR + '/pack/a.json'] = JSON.stringify({ ...newPack('a'), status: 'working', sessionId: 'sa' }) // the message woke it
  await tick(s.$)
  expect(s.sent.map((m) => m.to.sessionId).sort()).toEqual(['sa', 'sb']) // d has no sessionId: skipped
  expect(s.alpha().paused).toBe(null)
  expect(s.submits).toEqual(['[watchdog] run resumed. Ping the user once.'])
})

test('tick: no resume before until + 2 min while usage is still high', async () => {
  const s = setup({ alpha: { paused: { until: '2026-11-27T12:00:00Z', reason: 'x' } }, packs: { a: { status: 'paused' } }, now: Date.parse('2026-11-27T12:01:00Z'), usage: rate(97) })
  await tick(s.$)
  expect(s.sent).toEqual([])
})

test('tick: context 41 gives one handover submit', async () => {
  const s = setup({ usage: { rateLimits: [], context: { window: 1, percent: 41 } } })
  await tick(s.$)
  await tick(s.$)
  expect(s.submits).toEqual(['[watchdog] your context is at 41%. Write the handover and start a fresh alpha (see the alpha skill).'])
})

test('tick: a stuck pack is announced once per time stuck', async () => {
  const s = setup({ packs: { a: { status: 'stuck' } } })
  await tick(s.$)
  await tick(s.$)
  expect(s.submits.length).toBe(1)
  expect(s.submits[0]).toContain('a is stuck')
  s.files[`${DIR}/pack/a.json`] = JSON.stringify({ ...newPack('a'), status: 'working' })
  await tick(s.$)
  s.files[`${DIR}/pack/a.json`] = JSON.stringify({ ...newPack('a'), status: 'stuck' })
  await tick(s.$)
  expect(s.submits.length).toBe(2)
})

test('start_run: creates the run once, second call refuses', async () => {
  const s = setup({ alpha: null, role: false })
  const id = '20261127-1200-build-the-thing-now'
  const r = await onStart(s.$, { goal: 'Build the Thing, now!', mandate: 'm', criteria: ['c'], decisions: [] })
  expect(r.result).toContain(id)
  expect(s.files[`${ROOT}/current`]).toBe(id)
  expect(JSON.parse(s.files[`${ROOT}/runs/${id}/alpha.json`] as string).sessionName).toBe('sess-new')
  expect(s.role()).toEqual({ role: 'alpha', run: id, name: null })
  const r2 = await onStart(s.$, { goal: 'x', mandate: '', criteria: [], decisions: [] })
  expect(r2.result).toBe(`A run is active: ${id}. Use resume_run.`)
})

test('resume_run: new address in alpha.json, returns handover and summary', async () => {
  const s = setup({ role: false, files: { [`${DIR}/run.json`]: '{"id":"r1"}', [`${DIR}/handover.md`]: 'HAND' } })
  const r = await onResume(s.$, { id: 'r1' })
  expect(s.alpha().sessionName).toBe('sess-new')
  expect(s.files[`${ROOT}/current`]).toBe('r1')
  expect(s.role().role).toBe('alpha')
  expect(r.result).toContain('HAND')
  expect(r.result).toContain('0 pack')
  expect((await onResume(s.$, { id: 'nope' })).deny).toBeTruthy()
})

test('resume_run: path traversal id is denied', async () => {
  const s = setup({ role: false })
  expect((await onResume(s.$, { id: '../x' })).deny).toBeTruthy()
})

test('start/resume: a pack session cannot become alpha', async () => {
  const s = setup({ role: false, files: { [`${DIR}/run.json`]: '{}' } })
  await s.$.state.set({ key: 'role' }, { role: 'pack', run: 'r1', name: 'p' })
  expect((await onStart(s.$, { goal: 'g' })).deny).toBe('watchdog: a pack session cannot become the alpha.')
  expect((await onResume(s.$, { id: 'r1' })).deny).toBe('watchdog: a pack session cannot become the alpha.')
})

test('resume_run: live alpha is protected unless handover or same session; stale heartbeat is free', async () => {
  const run = { [`${DIR}/run.json`]: '{}' }
  const old = { sessionName: 'old' }
  expect((await onResume(setup({ role: false, files: run, alpha: old }).$, { id: 'r1' })).deny).toBe('watchdog: the alpha of run r1 is still active.')
  expect((await onResume(setup({ role: false, files: run, alpha: { sessionName: 'sess-new' } }).$, { id: 'r1' })).deny).toBeUndefined()
  expect((await onResume(setup({ role: false, files: run, alpha: { ...old, notified: { handover: true } } }).$, { id: 'r1' })).deny).toBeUndefined()
  expect((await onResume(setup({ role: false, files: { ...run, [`${DIR}/handover.md`]: 'H' }, alpha: old }).$, { id: 'r1' })).deny).toBeUndefined()
  expect((await onResume(setup({ role: false, files: run, alpha: { ...old, heartbeat: new Date(NOW - 600_000).toISOString() } }).$, { id: 'r1' })).deny).toBeUndefined()
})

test('C2: an old alpha whose run was taken over drops the role and stays quiet', async () => {
  const s = setup({ alpha: { sessionName: 'someone-else' }, usage: { rateLimits: [], context: { window: 1, percent: 50 } } })
  await tick(s.$)
  expect(s.role()).toEqual({ role: 'none', run: null, name: null })
  expect(s.submits).toEqual([])
  expect(s.alpha().sessionName).toBe('someone-else')
  expect(s.alpha().heartbeat).toBe(new Date(NOW - 60_000).toISOString())
})

test('I3: the highest fresh usage reading wins; a reading older than the alive window is ignored', async () => {
  const fresh = new Date(NOW + 1000).toISOString()
  const s = setup({ usage: rate(10), packs: { a: { usage: { fiveHour: 96, week: 20, at: fresh } } } })
  await tick(s.$)
  expect(s.alpha().usage).toMatchObject({ fiveHour: 96, week: 20 })
  expect(s.alpha().paused).toMatchObject({ reason: 'usage at 96%' })
  const recent = setup({ usage: rate(11), packs: { a: { usage: { fiveHour: 96, week: 20, at: new Date(NOW - 5000).toISOString() } } } })
  await tick(recent.$)
  expect(recent.alpha().usage.fiveHour).toBe(96) // a lower reading never talks the guard down
  const old = setup({ usage: rate(11), packs: { a: { usage: { fiveHour: 96, week: 20, at: new Date(NOW - 200_000).toISOString() } } } })
  await tick(old.$)
  expect(old.alpha().usage.fiveHour).toBe(11)
  const future = setup({ usage: rate(11), packs: { a: { usage: { fiveHour: 99, week: 20, at: new Date(NOW + 60_000).toISOString() } } } })
  await tick(future.$)
  expect(future.alpha().usage.fiveHour).toBe(11) // a reading from the future is not trusted
})

test('I4: a week pause waits for the week window, not the five-hour one', async () => {
  const wk = { rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt: '2026-11-27T13:00:00Z' }, { kind: 'seven_day', percentUsed: 99, resetsAt: '2026-12-01T00:00:00Z' }], context: { window: 1 } }
  const s = setup({ usage: wk })
  await tick(s.$)
  expect(s.alpha().paused).toMatchObject({ until: '2026-12-01T00:00:00Z', by: 'week' })
  const later = setup({ alpha: { paused: { until: '2026-12-01T00:00:00Z', reason: 'x', by: 'week' } }, usage: { ...wk, rateLimits: [wk.rateLimits[0], { kind: 'seven_day', percentUsed: 99, resetsAt: '2026-12-01T00:00:00Z' }] }, now: Date.parse('2026-11-27T13:05:00Z') })
  await tick(later.$)
  expect(later.alpha().paused).not.toBe(null) // five-hour reset passed, week still 99
  const back = setup({ alpha: { paused: { until: '2026-12-01T00:00:00Z', reason: 'x', by: 'week' } }, usage: { rateLimits: [{ kind: 'seven_day', percentUsed: 50, resetsAt: '2026-12-01T00:00:00Z' }], context: { window: 1 } } })
  await tick(back.$)
  expect(back.alpha().paused).toBe(null)
})

test('I5: no-new notice once per episode', async () => {
  const s = setup({ usage: rate(86) })
  await tick(s.$)
  await tick(s.$)
  expect(s.submits).toEqual(['[watchdog] usage at 86%: start no new packs.'])
})

test('I6: resume_run is denied while another run has a live alpha', async () => {
  const s = setup({ role: false, files: { [ROOT + '/current']: 'other', [ROOT + '/runs/other/alpha.json']: alphaFile({ sessionName: 'x' }), [DIR + '/run.json']: '{}' }, alpha: null })
  expect((await onResume(s.$, { id: 'r1' })).deny).toBe('watchdog: run other is active.')
})

test('I7: the run id carries the minute', async () => {
  const s = setup({ alpha: null, role: false })
  expect((await onStart(s.$, { goal: 'x' })).result).toContain('20261127-1200-x')
})

test('minor 4: a self-paused pack is woken when the alpha is fine again', async () => {
  const s = setup({ packs: { a: { status: 'paused', sessionId: 'sa' } } })
  await tick(s.$)
  expect(s.sent.map((m) => m.to.sessionId)).toEqual(['sa'])
})
