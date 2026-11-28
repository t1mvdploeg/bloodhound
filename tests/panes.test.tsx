import { test, expect } from 'claude-code/testing'
import { alphaLines, packLines, statusWord, refresh, openPanes, logoFor } from '../hooks/lib/panes'
import { LOGO_SMALL, LOGO_LARGE } from '../hooks/lib/logo'
import { newPack } from '../hooks/lib/runs'

const alpha = { sessionName: 'a', heartbeat: '', contextPct: null, usage: { fiveHour: 62, week: 41, resetsAt: null }, paused: null }
const pk = (name: string, o: any = {}) => ({ ...newPack(name), ...o })
const v = (o: any = {}) => ({ role: 'alpha' as const, ok: true, run: 'r1', goal: 'export endpoint', name: null, alpha, packs: [pk('api-fix', { contextPct: 38 }), pk('ui', { status: 'waiting' }), pk('mig', { status: 'rejected', lastFromAlpha: '2 tests red' }), pk('docs', { status: 'approved' })], ...o })

test('alpha lines: one line per pack with name and status word', () => {
  const l = alphaLines(v())
  expect(l[0]).toBe('run: r1')
  expect(l).toContain('● api-fix  working  ctx 38%')
  expect(l).toContain('◐ ui  question for alpha')
  expect(l).toContain('✗ mig  rejected: 2 tests red')
  expect(l).toContain('✓ docs  approved')
  expect(l.at(-1)).toBe('needs you: nothing')
})

test('status words and needs-you line', () => {
  expect(['review', 'stuck', 'paused'].map((s) => statusWord(pk('x', { status: s })))).toEqual(['in review', 'stuck', 'paused'])
  expect(alphaLines(v({ packs: [pk('s', { status: 'stuck' })] })).at(-1)).toBe('needs you: s')
})

test('status words for new statuses', () => {
  expect(statusWord(pk('x', { status: 'planned' }))).toBe('planned')
  expect(statusWord(pk('x', { status: 'pups', cost: { usd: null, pups: 4, running: 3, models: [] } }))).toBe('pups: 3')
  expect(statusWord(pk('x', { status: 'pups' }))).toBe('pups: 0')
  expect(statusWord(pk('x', { status: 'handover' }))).toBe('handing over')
  expect(alphaLines(v({ packs: [pk('p', { status: 'planned' }), pk('q', { status: 'pups' }), pk('h', { status: 'handover' })] }))).toEqual(expect.arrayContaining(['○ p  planned', '◎ q  pups: 0', '↻ h  handing over']))
})

test('alpha pane shows cost and howl', () => {
  const t0 = Date.parse('2026-11-28T10:00:00Z')
  const at = (min: number) => new Date(t0 - min * 60_000).toISOString()
  const packs = [
    pk('a', { contextPct: 38, lastProgressAt: at(31), cost: { usd: 1.2, pups: 4, running: 0, models: [] } }),
    pk('b', { lastProgressAt: at(29), cost: { usd: null, pups: 0, running: 0, models: [] } }),
    pk('c', { status: 'approved', lastProgressAt: at(300) }),
    pk('d', { status: 'planned', lastProgressAt: at(300) }),
  ]
  const l = alphaLines(v({ packs }), t0)
  expect(l).toContain('● a  working  ctx 38%  $1.20 · 4 pups')
  expect(l).toContain('● b  working  – · 0 pups')
  expect(l).toContain('howl: a')
  expect(alphaLines(v({ packs, silentMin: 20 }), t0)).toContain('howl: a, b')
  const rv = alphaLines(v({ packs: [pk('r', { status: 'review', lastProgressAt: at(300) })] }), t0)
  expect(rv.some((x) => x.startsWith('howl'))).toBe(false) // a pack in review may be quiet, like in the heartbeat
  expect(alphaLines(v({ packs }), t0 - 40 * 60_000).some((x) => x.startsWith('howl'))).toBe(false)
})

test('alpha pane shows the pup models in short form', () => {
  const c = (models: string[]) => alphaLines(v({ packs: [pk('a', { cost: { usd: 1.2, pups: 4, running: 0, models } })] })).find((x) => x.includes('pups'))
  expect(c(['claude-sonnet-5-5', 'claude-haiku-4-5-20251001', 'claude-sonnet-5-5'])).toBe('● a  working  $1.20 · 4 pups (sonnet, haiku)')
  expect(c([])).toBe('● a  working  $1.20 · 4 pups')
})

test('pack pane shows baseline and pin', () => {
  const pv = v({ role: 'pack', name: 'x', packs: [pk('x', { baseline: { command: 'npm test', summary: '12 pass, 1 fail', at: '' }, pinned: 'abcdef1234567', cost: { usd: 0.5, pups: 2, running: 1, models: [] } })] })
  const l = packLines(pv)
  expect(l).toContain('baseline: npm test → 12 pass, 1 fail')
  expect(l).toContain('pinned: abcdef1')
  expect(l).toContain('cost: $0.50 · 2 pups')
  const bare = packLines(v({ role: 'pack', name: 'x', packs: [pk('x')] }))
  expect(bare).toContain('baseline: –')
  expect(bare.some((x) => x.startsWith('pinned') || x.startsWith('cost'))).toBe(false)
})

test('pack lines include the stop line; a broken run shows "no run"; no view shows nothing', () => {
  const pv = v({ role: 'pack', name: 'api-fix' })
  expect(packLines(pv).at(-1)).toBe('stop: only after the done tool')
  expect(packLines(pv)[1]).toBe('status: working · ctx 38%')
  expect(alphaLines(v({ ok: false }))).toEqual(['no run'])
  expect(packLines(v({ ok: false, role: 'pack' }))).toEqual(['no run'])
  expect(alphaLines(null)).toEqual([])
})

const fake = (role: any, files: Record<string, string>) => {
  const opened: any[] = []
  let view: any = 'unset'
  const $ = {
    fs: { read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string }, write: async () => {}, list: async (d?: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1) })) },
    env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
    state: { get: async () => ({ value: role }), set: async (r: any, x: any) => { if (r.key === 'view') view = x } },
    clock: { now: async () => 0, every: () => ({ cancel() {} }) },
    ui: { open: async (a: any) => { opened.push(a) } },
  }
  return { $, opened, view: () => view }
}
const D = '/h/.claude/bloodhound/runs/r1'

test('refresh: broken or missing run folder gives ok: false; role none clears the view', async () => {
  const bad = fake({ role: 'alpha', run: 'r1', name: null }, { [`${D}/run.json`]: '{kapot' })
  await refresh(bad.$)
  expect(bad.view().ok).toBe(false)
  const none = fake(undefined, {})
  await refresh(none.$)
  expect(none.view()).toBe(null)
  const ok = fake({ role: 'alpha', run: 'r1', name: null }, { [`${D}/run.json`]: '{"goal":"g"}', [`${D}/pack/a.json`]: JSON.stringify(newPack('a')) })
  await refresh(ok.$)
  expect(ok.view()).toMatchObject({ ok: true, goal: 'g', packs: [{ name: 'a' }] })
})

test('openPanes: alpha and pack titles; no role opens nothing', async () => {
  const a = fake({ role: 'alpha', run: 'r1', name: null }, {})
  await openPanes(a.$)
  expect(a.opened).toEqual([{ id: 'bloodhound-alpha', title: 'BLOODHOUND · ALPHA' }])
  const p = fake({ role: 'pack', run: 'r1', name: 'a' }, {})
  await openPanes(p.$)
  expect(p.opened).toEqual([{ id: 'bloodhound-pack', title: 'BLOODHOUND · PACK' }])
  const n = fake(undefined, {})
  await openPanes(n.$)
  expect(n.opened).toEqual([])
})

const PANE = (requestId: string, surface: string) => ({ plugin: 'bloodhound', component: 'Pane', requestId, surface, props: { title: 't', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} } }) as any

test('the alpha pane lists the packs on terminal and mobile, the band shows the summary', async ($, on) => {
  on('state.get', () => ({ value: { value: v() } as any }))
  on('clock.now', () => ({ value: Date.now() }))
  for (const surface of ['terminal', 'mobile']) {
    const ui = await $.ui.mount(PANE('bloodhound-alpha', surface))
    expect((await ui.find({ type: 'Text', text: /api-fix/ }))?.text).toContain('working')
    await ui.unmount()
  }
})

test('the band shows the summary line for the alpha only', async ($, on) => {
  on('state.get', () => ({ value: { value: v() } as any }))
  const band = (props: any = {}) => ({ plugin: 'bloodhound', component: 'AbovePrompt', requestId: 'band', surface: 'mobile', props: { hasSurvey: false, isCollapsed: false, isWorking: false, ...props } }) as any
  const ui = await $.ui.mount(band())
  expect((await ui.find({ type: 'Text' }))?.text).toBe('4 pack · 0 needs you · 5h 62% · week 41%')
  await ui.unmount()
})
test('without a role nothing is drawn in the pane or the band', async ($, on) => {
  on('state.get', () => ({ value: { value: null } as any }))
  on('clock.now', () => ({ value: Date.now() }))
  const ui = await $.ui.mount(PANE('bloodhound-alpha', 'terminal'))
  expect(await ui.find({ type: 'Text' })).toBeFalsy()
  await ui.unmount()
})

test('logo: small inline or in a narrow dock, large only in a wide dock; every line fits', () => {
  expect(logoFor('inline', 200)).toBe(LOGO_SMALL)
  expect(logoFor('dock', 30)).toBe(LOGO_SMALL)
  expect(logoFor('dock', 42)).toBe(LOGO_LARGE)
  const width = (l: [string, string | null][]) => l.map(([s]) => s).join('').length
  expect(Math.max(...LOGO_SMALL.map(width))).toBeLessThanOrEqual(22)
  expect(Math.max(...LOGO_LARGE.map(width))).toBeLessThanOrEqual(40)
  for (const logo of [LOGO_SMALL, LOGO_LARGE]) expect(logo.flat().map(([, c]) => c)).toContain('#e5534b')
})
