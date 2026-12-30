import { test, expect } from 'claude-code/testing'
import { alphaLines, packLines, statusWord, paneWord, plain, refresh, openPanes } from '../hooks/lib/panes'
import { LOGO } from '../hooks/lib/logo'
import { newPack } from '../hooks/lib/runs'

const alpha = { sessionName: 'a', heartbeat: '', contextPct: null, usage: { fiveHour: 62, week: 41, resetsAt: null }, paused: null }
const pk = (name: string, o: any = {}) => ({ ...newPack(name), ...o })
const v = (o: any = {}) => ({ role: 'alpha' as const, ok: true, run: 'r1', goal: 'export endpoint', name: null, alpha, packs: [pk('api-fix', { contextPct: 38 }), pk('ui', { status: 'waiting' }), pk('mig', { status: 'rejected', lastFromAlpha: '2 tests red' }), pk('docs', { status: 'approved' })], ...o })
const t0 = Date.parse('2026-11-28T10:00:00Z')
const at = (min: number) => new Date(t0 - min * 60_000).toISOString()
const find = (l: string[], re: RegExp) => l.find((x) => re.test(x))
const cost = (usd: number | null, pups = 0, models: string[] = []) => ({ usd, pups, running: 0, models })

test('alpha pane: needs-you section only when something needs the user', () => {
  const quiet = plain(alphaLines(v({ startedAt: at(41) }), t0))
  expect(quiet.some((x) => x.includes('NEEDS YOU'))).toBe(false)
  expect(find(quiet, /^ {2}PACKS /)).toMatch(/ctx {3}cost$/)
  expect(quiet.some((x) => x.startsWith('  HUNT '))).toBe(true)
  const stuck = plain(alphaLines(v({ packs: [pk('s', { status: 'stuck', rejections: 3 })] }), t0))
  const i = stuck.findIndex((x) => x.includes('NEEDS YOU'))
  expect(stuck[i]).toMatch(/^ {2}NEEDS YOU ─+ 1$/)
  expect(stuck[i + 1]).toMatch(/^ ▌s rejected 3 times +stuck$/)
  const many = plain(alphaLines(v({ packs: [pk('s', { status: 'stuck' }), pk('h', { lastProgressAt: at(34) }), pk('q', { status: 'waiting', question: 'raw', forUser: 'which db?' }), pk('w', { status: 'waiting', question: 'which port?' })] }), t0))
  expect(find(many, /NEEDS YOU/)).toMatch(/ 3$/)
  expect(find(many, /^ ▌h /)).toBe(' ▌h silent 34 min                 howl')
  expect(find(many, /^ ▌q /)).toMatch(/which db\? +question$/)
  expect(many.some((x) => x.startsWith(' ▌w'))).toBe(false) // the alpha has not passed it on
  const w = many.findIndex((x) => /WITH ALPHA ─+ 1$/.test(x))
  expect(many[w + 1]).toBe('  w which port?')
  const look = plain(alphaLines(v({ packs: [pk('l', { status: 'waiting', taste: 'asked', question: 'taste: the first screen' })] }), t0))
  expect(find(look, /^ ▌l /)).toMatch(/the first screen +taste$/)
})

test('alpha pane: landed work is counted against every approved build pack', () => {
  const done = (n: string) => pk(n, { status: 'approved', pinned: 'a'.repeat(40) })
  const l = plain(alphaLines(v({ packs: [done('a'), done('b')], landed: { a: 'landed, tests green', b: 'not on main (not merged yet, or squashed or rebased)' } }), t0))
  expect(find(l, /^ {2}landed/)).toBe('  landed   1 of 2')
  expect(find(plain(alphaLines(v({ packs: [done('a')], landed: { a: 'landed, tests red' } }), t0)), /^ {2}landed/)).toBe('  landed   1 of 1 · tests red')
  expect(plain(alphaLines(v({ packs: [done('a')] }), t0)).some((x) => x.startsWith('  landed'))).toBe(false)
})

test('alpha pane: the needs-you label and its bar are red', () => {
  const l = alphaLines(v({ packs: [pk('s', { status: 'stuck' })] }), t0)
  const i = plain(l).findIndex((x) => x.includes('NEEDS YOU'))
  expect(l[i]!.find((r) => r[0].includes('NEEDS YOU'))).toEqual(['NEEDS YOU', '#f85149', true])
  expect(l[i + 1]!.find((r) => r[0].includes('▌'))![1]).toBe('#f85149')
})

test('alpha pane: a pack row has glyph, name, status word, ctx and cost; the detail line sits under it', () => {
  const l = plain(alphaLines(v({ verdicts: { talen: { round: 1 } }, packs: [
    pk('steden', { contextPct: 8, lastProgressAt: at(34), cost: cost(0.81, 2, ['claude-sonnet-5-5', 'claude-sonnet-5-5']) }),
    pk('talen', { status: 'review', contextPct: 22, updatedAt: at(3), cost: cost(1.4, 3) }),
    pk('api', { status: 'rejected', contextPct: 31, lastFromAlpha: '1) tests missing for empty input\n2) more', cost: cost(2.1) }),
  ] }), t0))
  const i = l.findIndex((x) => x.startsWith('  ● steden'))
  expect(l[i]).toBe('  ● steden  working          8%  $0.81')
  expect(l[i + 1]).toBe('    silent 34m · 2 pups · sonnet')
  expect(l[i + 2]).toBe('')
  expect(l[i + 3]).toBe('  ◐ talen   in review       22%  $1.40')
  expect(l[i + 4]).toBe('    round 2 · sent 3 min ago')
  expect(l[i + 6]).toBe('  × api     rejected        31%  $2.10')
  expect(l[i + 7]).toBe('    1) tests missing for empty input')
  // one right edge for the ctx column and one for the cost column
  const rows = l.filter((x) => /\$\d/.test(x) && x.includes('%'))
  expect(rows).toHaveLength(3)
  expect(new Set(rows.map((x) => x.length))).toEqual(new Set([38]))
  expect(new Set(rows.map((x) => x.indexOf('%')))).toEqual(new Set([30]))
})

test('alpha pane: 1 pup, 2 pups', () => {
  const d = (n: number) => find(plain(alphaLines(v({ packs: [pk('a', { cost: cost(1, n, ['claude-haiku-4-5-20251001']) })] }), t0)), /pups?/)
  expect(d(1)).toBe('    1 pup · haiku')
  expect(d(2)).toBe('    2 pups · haiku')
})

test("pane shows a pack's model", () => {
  const l = plain(alphaLines(v({ packs: [pk('a', { model: 'opus' }), pk('b', { status: 'working', model: 'claude-sonnet-5-5-20260101' }), pk('c')] }), t0, 40))
  expect(find(l, /opus/)).toBe('    opus')
  expect(find(l, /sonnet/)).toBe('    sonnet')
  expect(l.filter((x) => /opus|sonnet/.test(x)).length).toBe(2)
  expect(Math.max(...l.map((x) => x.length))).toBeLessThanOrEqual(40)
})

test('status words, with the rejection reason kept for /bloodhound-status', () => {
  expect(['review', 'stuck', 'paused'].map((s) => statusWord(pk('x', { status: s })))).toEqual(['in review', 'stuck', 'paused'])
  expect(statusWord(pk('x', { status: 'rejected', lastFromAlpha: '2 tests red' }))).toBe('rejected: 2 tests red')
  expect(statusWord(pk('x', { status: 'planned' }))).toBe('planned')
  expect(statusWord(pk('x', { status: 'pups', cost: { usd: null, pups: 4, running: 3, models: [] } }))).toBe('pups: 3')
  expect(statusWord(pk('x', { status: 'handover' }))).toBe('handing over')
  expect(paneWord(pk('x', { status: 'review' }), true)).toBe('review')
  expect(paneWord(pk('x', { status: 'review' }), false)).toBe('in review')
})

test('alpha pane: run section fits the run name, sums the cost and hides usage without a reading', () => {
  const run = 'a-very-long-run-name-that-would-wrap-mid-word-in-a-dock'
  const l = plain(alphaLines(v({ run, startedAt: at(41), packs: [pk('a', { cost: cost(1.2) }), pk('b', { cost: cost(3.11) })] }), t0))
  const r = l.find((x) => x.startsWith('  hunt '))!
  expect(r.length).toBeLessThanOrEqual(38)
  expect(r).toBe('  hunt     a-very-long-run-name-that…')
  expect(r.endsWith('…')).toBe(true)
  expect(run.startsWith(r.slice(11, -1))).toBe(true)
  expect(l).toContain('  elapsed  41 min')
  expect(l).toContain('  cost     $4.31')
  expect(l).toContain('  usage    5h 62% · week 41%')
  expect(l).toContain('  context  alpha –')
  const none = { ...alpha, usage: { fiveHour: null, week: null, resetsAt: null }, contextPct: 14 }
  const n = plain(alphaLines(v({ alpha: none, startedAt: at(125) }), t0))
  expect(n.some((x) => x.includes('usage'))).toBe(false)
  expect(n).toContain('  context  alpha 14%')
  expect(n).toContain('  elapsed  2h 05m')
})

test('header: the hound, then the name on one line with BLOOD red', () => {
  const l = alphaLines(v(), t0)
  const rows = plain(l)
  expect(rows[0]!.trim()).toBe(LOGO[0]!.map(([t]) => t).join('').trim())
  const n = LOGO.length + 1
  expect(rows[n]!.trim()).toBe('B L O O D H O U N D')
  expect(l[n]!.filter((r) => r[1])).toEqual([['B L O O D', '#f85149', true], ['H O U N D', '#e6edf3', true]])
  expect(rows[n + 1]).toBe('')  // one row for the name, then the run
})

test('header: under 40 columns only the name, no hound', () => {
  const rows = plain(alphaLines(v(), t0, 30))
  expect(rows[0]!.trim()).toBe('B L O O D H O U N D')
  expect(plain(alphaLines(v(), t0, 24))[0]!.trim()).toBe('B L O O D H O U N D')
})

test('narrow pane (30 columns): shorter status words, margin 1, nothing wider than the pane', () => {
  const packs = [pk('talen', { status: 'review', contextPct: 22, updatedAt: at(3), cost: cost(1.4, 3) }), pk('steden', { lastProgressAt: at(34), cost: cost(0.81, 2, ['claude-sonnet-5-5']) })]
  const l = plain(alphaLines(v({ packs, run: 'snelle-test-van-bloodhound' }), t0, 30))
  expect(Math.max(...l.map((x) => [...x].length))).toBeLessThanOrEqual(30)
  expect(l).toContain(' ◐ talen  review   22%  $1.40')
  expect(l).toContain('   round 1 · sent 3 min ago')
  expect(l).toContain('   silent 34m · 2 pups…')
  expect(l).toContain(' hunt     snelle-test-van…')
})

test('the hunt line drops the date and time the run id starts with', () => {
  const l = plain(alphaLines(v({ packs: [], run: '20261128-1700-paneelcheck' }), t0, 40))
  expect(l.some((x) => /hunt\s+paneelcheck$/.test(x))).toBe(true)
})

test('pack pane: status, baseline, last verdict, cost and the stop line at the bottom', () => {
  const x = pk('talen', { status: 'review', contextPct: 22, updatedAt: at(3), baseline: { command: 'npm test', summary: '41 passed, 0 failed', at: '' }, pinned: 'a3f9c21abc', cost: cost(1.4, 3, ['claude-sonnet-5-5', 'claude-haiku-4-5-20251001']) })
  const verdicts = { talen: { pack: 'talen', approved: false, notes: '1) add a test for an empty list\n2) README example uses old flag', commit: null, piece: null, at: '', round: 1 } }
  const l = plain(packLines(v({ role: 'pack', name: 'talen', packs: [x], verdicts }), t0, 40, 36))
  expect(l).toHaveLength(36)
  expect(l).toContain('  ◐ in review                  ctx 22%')
  expect(l).toContain('    round 2 · sent 3 min ago')
  expect(l).toContain('  command  npm test')
  expect(l).toContain('  pinned   a3f9c21')
  expect(find(l, /LAST VERDICT/)).toMatch(/^ {2}LAST VERDICT ─+ round 1 · rejected$/)
  expect(l).toContain('  1) add a test for an empty list')
  expect(l).toContain('  spent    $1.40')
  expect(l).toContain('  pups     3 · sonnet, haiku')
  expect(l.at(-1)).toBe('  stop     only after the done tool')
  expect(l.at(-2)).toMatch(/^ +─+$/)
  const bare = plain(packLines(v({ role: 'pack', name: 'x', packs: [pk('x')] }), t0))
  expect(bare).toContain('  result   –')
  expect(bare.some((y) => y.includes('LAST VERDICT') || y.includes('COST') || y.includes('pinned'))).toBe(false)
})

test('a broken run shows "no hunt"; no view shows nothing', () => {
  expect(plain(alphaLines(v({ ok: false })))).toEqual(['no hunt'])
  expect(plain(packLines(v({ ok: false, role: 'pack' })))).toEqual(['no hunt'])
  expect(alphaLines(null)).toEqual([])
  expect(packLines(null)).toEqual([])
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
  const verdict = { pack: 'a', approved: false, notes: 'n', commit: null, piece: null, at: '', round: 2 }
  const ok = fake({ role: 'alpha', run: 'r1', name: null }, { [`${D}/run.json`]: '{"goal":"g","createdAt":"2026-11-28T09:00:00Z"}', [`${D}/pack/a.json`]: JSON.stringify(newPack('a')), [`${D}/verdicts/a.json`]: JSON.stringify(verdict) })
  await refresh(ok.$)
  expect(ok.view()).toMatchObject({ ok: true, goal: 'g', startedAt: '2026-11-28T09:00:00Z', packs: [{ name: 'a' }], verdicts: { a: { round: 2 } } })
})

test('openPanes: alpha and pack titles on a black background; no role opens nothing', async () => {
  const a = fake({ role: 'alpha', run: 'r1', name: null }, {})
  await openPanes(a.$)
  expect(a.opened).toEqual([{ id: 'bloodhound-alpha', title: 'BLOODHOUND · ALPHA', backgroundColor: '#000000' }])
  const p = fake({ role: 'pack', run: 'r1', name: 'a' }, {})
  await openPanes(p.$)
  expect(p.opened).toEqual([{ id: 'bloodhound-pack', title: 'BLOODHOUND · PACK', backgroundColor: '#000000' }])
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
    expect(await ui.drawn()).toMatchObject({ type: 'Box', props: { backgroundColor: '#000000' } })
    await ui.unmount()
  }
})

test('the band shows the summary line for the alpha only', async ($, on) => {
  on('state.get', () => ({ value: { value: v() } as any }))
  const band = (props: any = {}) => ({ plugin: 'bloodhound', component: 'AbovePrompt', requestId: 'band', surface: 'mobile', props: { hasSurvey: false, isCollapsed: false, isWorking: false, ...props } }) as any
  const ui = await $.ui.mount(band())
  expect((await ui.find({ type: 'Text' }))?.text).toBe('4 packs · 0 need you · 5h 62% · week 41%')
  await ui.unmount()
})
test('another mod drawing the band shows below the summary line', async ($, on) => {
  on('state.get', () => ({ value: { value: v() } as any }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>other band</Text>
  })
  const ui = await $.ui.mount({ plugin: 'bloodhound', component: 'AbovePrompt', requestId: 'band', surface: 'terminal', props: { hasSurvey: false, isCollapsed: false, isWorking: false } } as any)
  expect(await ui.find({ type: 'Text', text: /4 packs/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /other band/ })).toBeDefined()
  await ui.unmount()
})
test('without a role nothing is drawn in the pane or the band', async ($, on) => {
  on('state.get', () => ({ value: { value: null } as any }))
  on('clock.now', () => ({ value: Date.now() }))
  const ui = await $.ui.mount(PANE('bloodhound-alpha', 'terminal'))
  expect(await ui.find({ type: 'Text' })).toBeFalsy()
  await ui.unmount()
})

test('logo: the hound fits a 40-column pane, is plain ASCII and keeps the blood red', () => {
  const width = (l: [string, string | null][]) => l.map(([t]) => [...t].length).reduce((a, b) => a + b, 0)
  expect(Math.max(...LOGO.map(width))).toBeLessThanOrEqual(38)
  expect(LOGO.flat().every(([t]) => /^[\x20-\x7e]*$/.test(t))).toBe(true)
  expect(LOGO.flat().map(([, c]) => c)).toContain('#f85149')
})

test('alpha pane: hunt cost adds the alpha and the earlier sessions', () => {
  const a = { ...alpha, cost: { usd: 0.5, before: 0.39, session: 'a' } }
  const l = plain(alphaLines(v({ alpha: a, startedAt: at(41), packs: [pk('a', { cost: { ...cost(1.2), before: 0.8 } }), pk('b', { cost: cost(3.11) })] }), t0))
  expect(l).toContain('  cost     $6.00 (alpha $0.89)')
})

test('the hunt cost line fits a 40-column pane', () => {
  const a = { ...alpha, cost: { usd: 12.34, before: 0, session: 'a' } }
  const r = plain(alphaLines(v({ alpha: a, startedAt: at(41), packs: [pk('a', { cost: cost(123.45) })] }), t0, 40)).find((x) => x.startsWith('  cost '))!
  expect(r).toBe('  cost     $135.79 (alpha $12.34)')
  const n = plain(alphaLines(v({ alpha: a, startedAt: at(41), packs: [pk('a', { cost: cost(123.45) })] }), t0)).find((x) => x.startsWith('  cost '))!
  expect(n).toBe(r)  // the default width is 40 too
})

test('pack row and pack pane show before plus usd', () => {
  const x = pk('a', { cost: { ...cost(1), before: 2 } })
  const row = plain(alphaLines(v({ packs: [x] }), t0)).find((l) => l.includes(' a '))!
  expect(row.endsWith('$3.00')).toBe(true)
  expect(plain(packLines(v({ role: 'pack', name: 'a', packs: [x] }), t0))).toContain('  spent    $3.00')
})

test('alpha pane: a screen for the taste stop needs the user and is named as such', () => {
  const l = plain(alphaLines(v({ packs: [pk('ui', { status: 'waiting', taste: 'asked', question: 'taste: calm blue' })] }), t0))
  expect(find(l, /^ ▌ui /)).toMatch(/^ ▌ui calm blue +taste$/)
  expect(find(l, /^ {2}◐ ui /)).toContain('your look')
})

test('alpha pane: tests only the alpha ran are named', () => {
  const l = plain(alphaLines(v({ packs: [pk('ui', { status: 'approved', verifyBy: 'alpha' }), pk('b', { status: 'approved' })] }), t0))
  expect(l.filter((x) => x.includes('tests reported by the alpha'))).toHaveLength(1)
})
