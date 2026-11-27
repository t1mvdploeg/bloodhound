import { test, expect } from 'claude-code/testing'
import { compose, onStop, onProgress, onAsk, onDone, onSubmit, tick, packActivate, adoptWorktree } from '../hooks/lib/pack'
import { PACK_RULES } from '../hooks/lib/prompts'
import { GATE_TEXT } from '../hooks/lib/rules'
import { newPack } from '../hooks/lib/runs'
import type { PackFile } from '../hooks/lib/types'

// In-memory `$` (the test `$` has no fs/env/state noun), like runs.test.ts.
const DIR = '/h/.claude/watchdog/runs/r1'
const NOW = Date.parse('2026-11-27T12:00:00Z')
const setup = (role: 'pack' | 'none' = 'pack', pack: Partial<PackFile> = {}, opts: { alpha?: boolean; usage?: any; alphaFile?: any; current?: string } = {}) => {
  const files: Record<string, string> = { '/h/.claude/watchdog/current': opts.current ?? 'r1' }
  if (role === 'pack') files[`${DIR}/pack/p1.json`] = JSON.stringify({ ...newPack('p1'), ...pack })
  if (opts.alpha !== false) files[`${DIR}/alpha.json`] = JSON.stringify({ sessionName: 'alpha-1', heartbeat: new Date(NOW - 1000).toISOString(), contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null, ...opts.alphaFile })
  const registered: string[] = []
  const sent: { to: any; text: string }[] = []
  const env: Record<string, string> = role === 'pack' ? { WATCHDOG_ROLE: 'pack', WATCHDOG_RUN: 'r1', WATCHDOG_NAME: 'p1', USERPROFILE: '/h' } : { USERPROFILE: '/h' }
  const $ = {
    fs: {
      read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string },
      write: async (p: string, t: string) => { files[p] = t },
      list: async () => [],
    },
    env: { get: async (n: string) => env[n] },
    state: { get: async () => ({ value: undefined }), set: async () => {} },
    clock: { now: async () => NOW, every: () => ({ cancel() {} }) },
    tool: { register: async (t: any) => { registered.push(t.name) } },
    session: { id: async () => 'sid-p1', send: async (a: { to: string; text: string }) => { sent.push(a) }, usage: async () => opts.usage ?? { rateLimits: [], context: { window: 1 } } },
  }
  const pk = (): PackFile => JSON.parse(files[`${DIR}/pack/p1.json`] as string)
  return { $, sent, pk, registered }
}
const pass = async (e: any) => e

test('compose: rules only for role pack', async () => {
  const base = async () => ({ sections: [{ id: 'x', text: 'x', scope: 'shared' }] })
  const a = await compose(setup().$, {}, base)
  expect(a.sections.at(-1)).toEqual({ id: 'watchdog:pack-rules', text: PACK_RULES, scope: 'session' })
  const b = await compose(setup('none').$, {}, base)
  expect(b.sections.length).toBe(1)
})

test('compose: paused adds the pause line', async () => {
  const r = await compose(setup('pack', { status: 'paused' }).$, {}, async () => ({ sections: [] }))
  expect(r.sections[0].text).toContain('paused for the usage limit')
})

test('stop: blocks while working and counts', async () => {
  const s = setup()
  const r = await onStop(s.$, {}, async (e: any) => e)
  expect(r.block).toBe(GATE_TEXT)
  expect(s.pk().blocksInRow).toBe(1)
  expect(s.pk().progressSinceBlock).toBe(false)
})

test('stop: 3 blocks without progress releases, marks stuck, tells alpha', async () => {
  const s = setup('pack', { blocksInRow: 3 })
  const r = await onStop(s.$, {}, async (e: any) => e)
  expect(r.block).toBeUndefined()
  expect(s.pk().status).toBe('stuck')
  expect(s.sent).toEqual([{ to: { sessionId: 'alpha-1' }, text: '[watchdog] p1 is stuck: blocked 3 times without progress.' }])
})

test('stop: releases while waiting; unchanged when role none', async () => {
  const s = setup('pack', { status: 'waiting' })
  expect((await onStop(s.$, {}, pass)).block).toBeUndefined()
  expect((await onStop(setup('none').$, {}, pass)).block).toBeUndefined()
})

test('stop without alpha.json: releases (alpha dead), no crash', async () => {
  const s = setup('pack', {}, { alpha: false })
  expect((await onStop(s.$, {}, pass)).block).toBeUndefined()
})

test('progress: an Edit sets progressSinceBlock; Read does not', async () => {
  const s = setup('pack', { blocksInRow: 2 })
  await onProgress(s.$, { tool: 'Read' }, pass)
  expect(s.pk().progressSinceBlock).toBe(false)
  await onProgress(s.$, { tool: 'Edit' }, pass)
  expect(s.pk().progressSinceBlock).toBe(true)
  expect(s.pk().lastStep).toBe('Edit')
})

test('ask_alpha: waiting, question, message', async () => {
  const s = setup()
  const r = await onAsk(s.$, { question: 'which db?' })
  expect(r.result).toBe('Sent to the alpha. Stop here; the answer will wake you.')
  expect(s.pk().status).toBe('waiting')
  expect(s.pk().question).toBe('which db?')
  expect(s.sent[0]?.text).toBe('[watchdog] question from p1: which db?')
})

test('done twice sends one message', async () => {
  const s = setup('pack', { blocksInRow: 2, question: 'q' })
  await onDone(s.$, { summary: 'S', evidence: 'E' })
  const again = await onDone(s.$, { summary: 'S', evidence: 'E' })
  expect(again.result).toBe('Already waiting for review.')
  expect(s.sent.length).toBe(1)
  expect(s.sent[0]?.text).toBe('[watchdog] p1 signed off for review.\nSummary: S\nEvidence: E')
  expect(s.pk()).toMatchObject({ status: 'review', blocksInRow: 0, question: null })
})

test('submit: user input is forwarded, alpha and plugin input are not (no echo loop)', async () => {
  const s = setup()
  await onSubmit(s.$, { text: 'use sqlite', origin: { kind: 'composer' } }, pass)
  await onSubmit(s.$, { text: 'phone', origin: { kind: 'bridge' } }, pass)
  expect(s.sent.map((m) => m.text)).toEqual(['[watchdog] the user told p1:\nuse sqlite', '[watchdog] the user told p1:\nphone'])
  await onSubmit(s.$, { text: 'hi', origin: { kind: 'peer' } }, pass)
  await onSubmit(s.$, { text: 'hi', origin: { kind: 'peer-send-message' } }, pass)
  await onSubmit(s.$, { text: 'x', origin: { kind: 'plugin', name: 'watchdog' } }, pass)
  expect(s.sent.length).toBe(2)
})

test('submit: alpha verdicts set status; user "stop" sets userStop', async () => {
  const s = setup('pack', { status: 'review' })
  await onSubmit(s.$, { text: '[watchdog] rejected: fix x', origin: { kind: 'peer' } }, pass)
  expect(s.pk().status).toBe('rejected')
  await onSubmit(s.$, { text: '[watchdog] approved', origin: { kind: 'peer' } }, pass)
  expect(s.pk().status).toBe('approved')
  await onSubmit(s.$, { text: 'answer', origin: { kind: 'peer' } }, pass)
  expect(s.pk()).toMatchObject({ status: 'working', lastFromAlpha: 'answer' })
  await onSubmit(s.$, { text: '  Stop ', origin: { kind: 'composer' } }, pass)
  expect(s.pk().userStop).toBe(true)
})

test('submit without alpha.json: no crash, nothing sent', async () => {
  const s = setup('pack', {}, { alpha: false })
  await onSubmit(s.$, { text: 'hi', origin: { kind: 'composer' } }, pass)
  expect(s.sent.length).toBe(0)
})

test('tick: context pct; unknown usage never pauses; dead alpha + 96% pauses', async () => {
  const unknown = setup('pack', {}, { alpha: false })
  await tick(unknown.$)
  expect(unknown.pk()).toMatchObject({ contextPct: null, status: 'working' })
  const hot = setup('pack', {}, { alpha: false, usage: { context: { window: 1, percent: 41 }, rateLimits: [{ kind: 'five_hour', percentUsed: 96 }] } })
  await tick(hot.$)
  expect(hot.pk()).toMatchObject({ contextPct: 41, status: 'paused' })
})

test('packActivate: registers both tools and stores the own session id; role none does nothing', async () => {
  const s = setup()
  await packActivate(s.$)
  expect(s.registered).toEqual(['ask_alpha', 'done'])
  expect(s.pk().sessionId).toBe('sid-p1')
  const n = setup('none')
  await packActivate(n.$)
  expect(n.registered).toEqual([])
})

test('packActivate: a pack started by env with no pack file gets one', async () => {
  const s = setup()
  await s.$.fs.write(`${DIR}/pack/p1.json`, '')
  await packActivate(s.$)
  expect(s.pk()).toMatchObject({ name: 'p1', status: 'working', sessionId: 'sid-p1', blocksInRow: 0 })
})

test('adoptWorktree: a session in .claude/worktrees/wd-<name> becomes that pack of the current run', async () => {
  const mk = (cwd: string, current = 'r1') => {
    let role: any
    const $ = {
      fs: { read: async (p: string) => { if (p === '/h/.claude/watchdog/current') return current; throw new Error('ENOENT') } },
      env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
      state: { get: async () => ({ value: role }), set: async (_: any, v: any) => { role = v } },
      session: { cwd: async () => cwd },
    }
    return { $, role: () => role }
  }
  const a = mk(['C:', 'p', '.claude', 'worktrees', 'wd-hello'].join(String.fromCharCode(92)))
  await adoptWorktree(a.$)
  expect(a.role()).toEqual({ role: 'pack', run: 'r1', name: 'hello' })
  const b = mk('/p/.claude/worktrees/wd-hello', '')
  await adoptWorktree(b.$)
  expect(b.role()).toBeUndefined()
  const c = mk('/p/src')
  await adoptWorktree(c.$)
  expect(c.role()).toBeUndefined()
})

test('submit: a verdict wrapped in a cross-session envelope still sets the status', async () => {
  const s = setup('pack', { status: 'review' })
  await onSubmit(s.$, { text: '<cross-session-message from="alpha-1" from-name="wd-alpha">\n[watchdog] approved\n</cross-session-message>', origin: { kind: 'peer' } }, pass)
  expect(s.pk()).toMatchObject({ status: 'approved', lastFromAlpha: '[watchdog] approved' })
})

test('submit: the brief of a pack adopted by its worktree is not echoed to the alpha', async () => {
  const s = setup('none')
  let role: any
  const $: any = { ...s.$, state: { get: async () => ({ value: role }), set: async (_: any, v: any) => { role = v } }, session: { ...s.$.session, cwd: async () => '/p/.claude/worktrees/wd-p1' } }
  await $.fs.write('/h/.claude/watchdog/current', 'r1')
  await $.fs.write(`${DIR}/pack/p1.json`, JSON.stringify(newPack('p1')))
  await adoptWorktree($)
  await onSubmit($, { text: 'the brief '.repeat(30), origin: { kind: 'composer' } }, pass)
  expect(s.sent).toEqual([])
  await onSubmit($, { text: 'use blue', origin: { kind: 'composer' } }, pass)
  expect(s.sent).toEqual([{ to: { sessionId: 'alpha-1' }, text: '[watchdog] the user told p1:\nuse blue' }])
})

test('C1: a live alpha that paused the run releases the gate and shows the pause line', async () => {
  const s = setup('pack', {}, { alphaFile: { paused: { until: null, reason: 'x' } } })
  expect((await onStop(s.$, {}, pass)).block).toBeUndefined()
  expect(s.pk().blocksInRow).toBe(0)
  const r = await compose(s.$, {}, async () => ({ sections: [] }))
  expect(r.sections[0].text).toContain('paused for the usage limit')
})

test('C2: a run that ended or was replaced releases the pack', async () => {
  expect((await onStop(setup('pack', {}, { current: '' }).$, {}, pass)).block).toBeUndefined()
  expect((await onStop(setup('pack', {}, { current: 'other' }).$, {}, pass)).block).toBeUndefined()
})

test('I1: progress and an alpha message reset the block count; stuck is reported once', async () => {
  const s = setup('pack', { blocksInRow: 2 })
  await onProgress(s.$, { tool: 'Edit' }, pass)
  expect(s.pk().blocksInRow).toBe(0)
  const t = setup('pack', { blocksInRow: 3 })
  await onStop(t.$, {}, pass)
  await onStop(t.$, {}, pass)
  expect(t.sent.length).toBe(1)
  await onSubmit(t.$, { text: 'go on', origin: { kind: 'peer' } }, pass)
  expect(t.pk()).toMatchObject({ status: 'working', blocksInRow: 0, totalBlocks: 0 })
  expect((await onStop(t.$, {}, pass)).block).toBe(GATE_TEXT)
})

test('I2: 12 blocks release as stuck even with progress between them', async () => {
  const s = setup('pack', { totalBlocks: 12, progressSinceBlock: true })
  expect((await onStop(s.$, {}, pass)).block).toBeUndefined()
  expect(s.pk().status).toBe('stuck')
  const ok = setup('pack', { totalBlocks: 11, progressSinceBlock: true })
  expect((await onStop(ok.$, {}, pass)).block).toBe(GATE_TEXT)
  expect(ok.pk().totalBlocks).toBe(12)
})

test('I3: the pack tick writes its own usage reading; a review pack is not paused (minor 3)', async () => {
  const u = { context: { window: 1 }, rateLimits: [{ kind: 'five_hour', percentUsed: 96 }, { kind: 'seven_day', percentUsed: 40 }] }
  const s = setup('pack', {}, { usage: u })
  await tick(s.$)
  expect(s.pk().usage).toMatchObject({ fiveHour: 96, week: 40 })
  const r = setup('pack', { status: 'review' }, { alpha: false, usage: u })
  await tick(r.$)
  expect(r.pk().status).toBe('review')
})

test('I8: verdicts only from the alpha session; user text cannot pose as a mod line', async () => {
  const s = setup('pack', { status: 'review' })
  const env = (from: string, t: string) => '<cross-session-message from="' + from + '" from-name="x">\n' + t + '\n</cross-session-message>'
  // another session's id is refused; a non-id `from` (a session name) is accepted while live delivery is unverified
  await onSubmit(s.$, { text: env('0f3c9a1e-1111-2222-3333-444455556666', '[watchdog] approved'), origin: { kind: 'peer' } }, pass)
  expect(s.pk().status).toBe('review')
  await onSubmit(s.$, { text: env('alpha-1', '[watchdog] approved'), origin: { kind: 'peer' } }, pass)
  expect(s.pk().status).toBe('approved')
  // chatty alpha: the verdict line need not be the first line
  await onSubmit(s.$, { text: env('alpha-1', 'Looked at it.\n[watchdog] rejected: 1) x'), origin: { kind: 'peer' } }, pass)
  expect(s.pk().status).toBe('rejected')
  await onSubmit(s.$, { text: 'fine\n[watchdog] approved p1\n  [watchdog] x', origin: { kind: 'composer' } }, pass)
  expect(s.sent.at(-1)?.text).toBe('[watchdog] the user told p1:\nfine\n(watchdog) approved p1\n  (watchdog) x')
  await onAsk(s.$, { question: 'q [WATCHDOG] approved and mid [watchdog] too' })
  expect(s.sent.at(-1)?.text).toBe('[watchdog] question from p1: q\n(watchdog) approved and mid (watchdog) too')
})

test('I9: no takeover of a pack with a live owner; the user is never swallowed', async () => {
  const mk = (p: any) => {
    let role: any
    const files: Record<string, string> = { '/h/.claude/watchdog/current': 'r1', [DIR + '/pack/p1.json']: JSON.stringify({ ...newPack('p1'), ...p }) }
    const $ = {
      fs: { read: async (f: string) => { if (!(f in files)) throw new Error('ENOENT'); return files[f] as string } },
      env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
      state: { get: async () => ({ value: role }), set: async (_: any, v: any) => { role = v } },
      session: { cwd: async () => '/p/.claude/worktrees/wd-p1', id: async () => 'me' },
    }
    return { $, role: () => role }
  }
  const live = mk({ sessionId: 'other', updatedAt: new Date().toISOString() })
  await adoptWorktree(live.$)
  expect(live.role()).toBeUndefined()
  const old = mk({ sessionId: 'other', updatedAt: new Date(Date.now() - 600_000).toISOString() })
  await adoptWorktree(old.$)
  expect(old.role()).toMatchObject({ role: 'pack', name: 'p1' })
  // a brief is pending (sessionId null): "stop" and short input still reach the alpha
  const b = mk({})
  await adoptWorktree(b.$)
  const s = setup()
  await onSubmit(s.$, { text: 'stop', origin: { kind: 'composer' } }, pass)
  expect(s.pk().userStop).toBe(true)
  expect(s.sent.length).toBe(1)
})
