import { atom, read } from 'claude-code'
import type { PluginState, Register } from 'claude-code'
import { LIMITS, type AlphaFile, type Limits, type PackFile, type Verdict } from './types'
import { costTotal, summaryLine } from './rules'
import { silent } from './heartbeat'
import { limitsFor, listPacks, readAlpha, readPack, readRun, readVerdict } from './runs'
import { getRole } from './role'
import { LOGO } from './logo'
import { approvedBuilds } from './landed'
import { readUnleash, settle, workedLine, type Unleash } from './stint'

type On = Parameters<Register>[0]
type Dollar = any
type View = Omit<NonNullable<PluginState['bloodhound']['view']>, 'alpha' | 'packs'> & { alpha: AlphaFile | null; packs: PackFile[]; silentMin?: number; startedAt?: string; verdicts?: Record<string, Verdict>; landed?: Record<string, string>; unleash?: Unleash }

const ALPHA_PANE = 'bloodhound-alpha'
const PACK_PANE = 'bloodhound-pack'
const viewRef = { plugin: 'bloodhound', key: 'view' } as const
const view = atom(viewRef, null)

// Palette: one accent (the ear red); the rest is a grey ladder on black.
export const K = { hi: '#e6edf3', fg: '#c9d1d9', mid: '#8b949e', dim: '#6e7681', rule: '#2a3038', red: '#f85149' }
export const BG = '#000000'
export const STOP_LINE = 'only after the done tool'

// A pane line is a list of [text, color | null, bold?] runs; the render only maps them to Text.
export type Run = [string, string | null, boolean?]
export type Line = Run[]
export const plain = (lines: Line[]): string[] => lines.map((l) => l.map((r) => r[0]).join(''))

type St = { fg?: string; bold?: boolean }
const len = (s: string) => [...s].length
// Shorten to n columns at a word or hyphen boundary, ending in an ellipsis.
export function fit(s: string, n: number): string {
  if (len(s) <= n) return s
  const cut = [...s].slice(0, Math.max(0, n - 1)).join('')
  const at = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('-'))
  return (at > n / 2 ? cut.slice(0, at) : cut).replace(/[ \-·]+$/, '') + '…'
}
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
// claude-sonnet-5-5 -> sonnet
const model = (m: string) => m.replace(/^claude-/, '').replace(/(-\d+)+$/, '')
const models = (c: NonNullable<PackFile['cost']>) => [...new Set(c.models.map(model))].join(', ')
const usd = (n: number | null | undefined) => (n == null ? '–' : `$${n.toFixed(2)}`)
const pct = (n: number | null | undefined) => (n == null ? '–' : `${n}%`)
const mins = (iso: string | undefined, nowMs: number) => { const t = Date.parse(iso ?? ''); return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((nowMs - t) / 60_000)) }
const dur = (m: number) => (m < 1 ? '<1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`)

// A fixed grid of terminal cells, filled by put/right/center, then read out as runs per row.
function Pane(W: number, H: number) {
  type Cell = { ch: string; fg?: string; bold?: boolean }
  const rows: Cell[][] = []
  const row = (r: number) => (rows[r] ??= Array.from({ length: W }, () => ({ ch: ' ' })))
  const m = W >= 40 ? 2 : 1, end = W - 1 - m
  const p = {
    W, H, m, end, r: 0,
    put(r: number, c: number, s: string, st: St = {}) { [...s].forEach((ch, i) => { if (c + i >= 0 && c + i < W) row(r)[c + i] = { ch, ...st } }) },
    right(r: number, e: number, s: string, st?: St) { p.put(r, e - len(s) + 1, s, st) },
    center(r: number, s: string, st?: St) { p.put(r, Math.floor((W - len(s)) / 2), s, st) },
    blank(n = 1) { p.r += n },
    logo() {
      const w = Math.max(...LOGO.map((l) => l.reduce((a, [t]) => a + len(t), 0)))
      const off = Math.floor((W - w) / 2)
      for (const line of LOGO) { let c = off; for (const [t, col] of line) { if (col) p.put(p.r, c, t, { fg: col }); c += len(t) } p.r++ }
    },
    // A dim section label, a hairline rule to the right edge, and optional labels set into the rule.
    section(label: string, st: St = { fg: K.dim }, marks: [number, string, St?][] = []) {
      p.put(p.r, m, label, st)
      for (let c = m + len(label) + 1; c <= end; c++) row(p.r)[c] = { ch: '─', fg: K.rule }
      // Labels set into the rule: the rule stops before the first one, so column heads stand alone.
      const first = Math.min(end + 1, ...marks.map(([e, s]) => e - len(s)))
      for (let c = first; c <= end; c++) row(p.r)[c] = { ch: ' ' }
      for (const [e, s, mst] of marks) p.right(p.r, e, s, mst ?? { fg: K.dim })
      p.r++
    },
    kv(k: string, v: string, vst: St = { fg: K.fg }) { p.put(p.r, m, k, { fg: K.dim }); p.put(p.r, m + 9, fit(v, end - m - 8), vst); p.r++ },
    lines(): Line[] {
      return Array.from({ length: Math.max(p.r, rows.length) }, (_, i) => {
        const out: Line = []
        for (const { ch, fg, bold } of row(i)) {
          const last = out.at(-1)
          if (last && last[1] === (fg ?? null) && !!last[2] === !!bold) last[0] += ch
          else out.push(bold ? [ch, fg ?? null, true] : [ch, fg ?? null])
        }
        const tail = out.at(-1)
        if (tail && tail[1] === null) { tail[0] = tail[0].trimEnd(); if (!tail[0]) out.pop() }
        return out
      })
    },
  }
  return p
}
type PaneT = ReturnType<typeof Pane>

function head(p: PaneT, sub?: string) {
  if (p.W >= 40) { p.logo(); p.blank() }  // the hound is 38 columns; a narrower pane shows only the name
  // The name is one line of text, so the pane keeps its rows for the run: BLOOD in the red of the trail.
  const off = Math.floor((p.W - 19) / 2)
  p.put(p.r, off, 'B L O O D', { fg: K.red, bold: true }); p.put(p.r++, off + 10, 'H O U N D', { fg: K.hi, bold: true })
  if (sub) p.center(p.r++, sub, { fg: K.dim })
  p.blank()
}

export function statusWord(p: PackFile): string {
  switch (p.status) {
    case 'working': return 'working'
    case 'waiting': return p.taste === 'asked' ? 'your look' : p.forUser ? 'question for you' : 'question for alpha'
    case 'review': return 'in review'
    case 'rejected': {
      const why = (p.lastFromAlpha ?? '').slice(0, 40)
      return why ? `rejected: ${why}` : 'rejected'
    }
    case 'approved': return 'approved'
    case 'stuck': return 'stuck'
    case 'paused': return 'paused'
    case 'planned': return 'planned'
    case 'pups': return `pups: ${p.cost?.running ?? 0}`
    case 'handover': return 'handing over'
  }
}
// The status word on a pane row: a rejection's reason goes on the detail line, and a narrow pane gets shorter words.
export function paneWord(p: PackFile, compact: boolean): string {
  switch (p.status) {
    case 'waiting': return p.taste === 'asked' ? 'your look' : p.forUser ? (compact ? 'for you' : 'asking you') : compact ? 'asking' : 'asking alpha'
    case 'review': return compact ? 'review' : 'in review'
    case 'rejected': return 'rejected'
    case 'handover': return compact ? 'handover' : 'handing over'
    case 'pups': return `pups ${p.cost?.running ?? 0}`
    default: return statusWord(p)
  }
}
// '‖' for paused: the pause emoji is two cells wide and would push the figures out of their column.
const GLYPH: Record<PackFile['status'], string> = { working: '●', waiting: '◐', review: '◐', rejected: '×', approved: '✓', stuck: '!', paused: '‖', planned: '○', pups: '◎', handover: '↻' }

type Need = { name: string; what: string; kind: 'stuck' | 'howl' | 'question' | 'taste' }
// One line per pack that needs the user: a question only once the alpha passed it on (or let it wait too long).
function needsYou(packs: PackFile[], nowMs: number, l: Limits): Need[] {
  return packs.flatMap((p): Need[] => {
    if (p.status === 'stuck') return [{ name: p.name, what: p.rejections >= l.maxRejections ? `rejected ${plural(p.rejections, 'time')}` : 'needs a decision', kind: 'stuck' }]
    if (silent(p, nowMs, l)) return [{ name: p.name, what: `silent ${mins(p.lastProgressAt, nowMs)} min`, kind: 'howl' }]
    if (p.status === 'waiting' && p.taste === 'asked') return [{ name: p.name, what: (p.question ?? '').replace(/^taste: /, ''), kind: 'taste' }]
    if (p.forUser) return [{ name: p.name, what: p.forUser.split('\n').join(' '), kind: 'question' }]
    return []
  })
}

// The line under a pack's name, most important part first: silence, then the round or rejection note, then the pups.
function detail(p: PackFile, v: Verdict | undefined, nowMs: number, l: Limits): [string, string][] {
  const parts: [string, string][] = []
  if (p.model) parts.push([model(p.model), K.dim])
  if (p.verifyBy === 'alpha') parts.push(['tests reported by the alpha', K.mid])
  if (silent(p, nowMs, l)) parts.push([`silent ${mins(p.lastProgressAt, nowMs)}m`, K.mid])
  if (p.status === 'review') parts.push([`round ${(v?.round ?? 0) + 1} · sent ${dur(mins(p.updatedAt, nowMs))} ago`, K.dim])
  else if (p.status === 'rejected') { const n = (p.lastFromAlpha ?? '').split('\n').map((x) => x.trim()).find(Boolean); if (n) parts.push([n, K.dim]) }
  else if (p.status === 'waiting' && p.question) parts.push([p.question, K.dim])
  else if (['working', 'pups'].includes(p.status) && p.cost?.pups) parts.push([[plural(p.cost.pups, 'pup'), models(p.cost)].filter(Boolean).join(' · '), K.dim])
  return parts.map(([t, c], i) => [i ? ` · ${t}` : t, c])
}
// Draws the detail runs from column c; a shortened run ends the line.
function putDetail(p: PaneT, c: number, parts: [string, string][]) {
  for (const [t, col] of parts) {
    const room = p.end - c + 1
    if (room < 4) break
    const s = fit(t, room); p.put(p.r, c, s, { fg: col }); c += len(s)
    if (s !== t) break
  }
  if (parts.length) p.r++
}

const NO_RUN: Line[] = [[['no hunt', K.mid]]]

// Pure view models: what the panes print, as lines of runs. W is the pane width in columns, H its height in rows.
export function alphaLines(v: View | null, nowMs = Date.now(), W = 40, H = 0): Line[] {
  if (!v) return []
  if (!v.ok) return NO_RUN
  const p = Pane(W, H), { m, end } = p
  const l = { ...LIMITS, silentMin: v.silentMin ?? LIMITS.silentMin }
  head(p)  // the host title already says ALPHA

  const needs = needsYou(v.packs, nowMs, l)
  if (needs.length) {
    p.section('NEEDS YOU', { fg: K.red, bold: true }, [[end, String(needs.length), { fg: K.red, bold: true }]])
    for (const n of needs) {
      p.put(p.r, m - 1, '▌', { fg: K.red })
      p.put(p.r, m, n.name, { fg: K.hi, bold: true })
      p.right(p.r, end, n.kind, { fg: K.dim })
      const c = m + len(n.name) + 1
      p.put(p.r, c, fit(n.what, end - len(n.kind) - c), { fg: K.fg })
      p.r++
    }
    p.blank()
  }

  const asking = v.packs.filter((x) => x.status === 'waiting' && x.question && !needs.some((n) => n.name === x.name))
  if (asking.length) {
    p.section('WITH ALPHA', undefined, [[end, String(asking.length)]])
    for (const x of asking) {
      p.put(p.r, m, x.name, { fg: K.fg })
      const c = m + len(x.name) + 1
      p.put(p.r++, c, fit(x.question!.split('\n').join(' '), end - c + 1), { fg: K.dim })
    }
    p.blank()
  }

  const compact = W < 40, ctxEnd = end - 7, gap = compact ? 1 : 2
  // Name and status share the room left of the ctx column; a long name is shortened, never the figures.
  const nameW = Math.min(Math.max(0, ...v.packs.map((x) => len(x.name))), ctxEnd - 4 - (m + 2) - gap - 6)
  p.section('PACKS', undefined, [[ctxEnd, 'ctx'], [end, 'cost']])
  if (!v.packs.length) p.put(p.r++, m, 'no packs yet', { fg: K.dim })
  v.packs.forEach((x, i) => {
    if (i) p.blank()
    const hot = needs.some((n) => n.name === x.name)
    p.put(p.r, m, GLYPH[x.status], { fg: hot ? K.red : x.status === 'working' ? K.hi : K.mid })
    p.put(p.r, m + 2, fit(x.name, nameW), { fg: K.hi, bold: true })
    const at = m + 2 + nameW + gap, ctxW = x.contextPct === null ? 0 : len(`${x.contextPct}%`)
    p.put(p.r, at, fit(paneWord(x, compact), ctxEnd - ctxW - at), { fg: K.mid })
    if (x.contextPct !== null) p.right(p.r, ctxEnd, `${x.contextPct}%`, { fg: K.fg })
    if (x.cost) p.right(p.r, end, usd(costTotal(x.cost)), { fg: K.fg })
    p.r++
    putDetail(p, m + 2, detail(x, v.verdicts?.[x.name], nowMs, l))
  })
  p.blank()

  const a = v.alpha, u = a?.usage
  p.section('HUNT')
  p.kv('hunt', v.run.replace(/^\d{8}-\d{4}-/, ''))  // the id starts with date and time; elapsed already says when
  p.kv('elapsed', v.startedAt && !Number.isNaN(Date.parse(v.startedAt)) ? dur(mins(v.startedAt, nowMs)) : '–')
  const spent = v.packs.map((x) => costTotal(x.cost)), mine = costTotal(a?.cost)
  const total = spent.some((n) => n !== null) || mine !== null ? spent.reduce<number>((s, n) => s + (n ?? 0), 0) + (mine ?? 0) : null
  p.kv('cost', total === null ? '–' : `${usd(total)}${mine === null ? '' : ` (alpha ${usd(mine)})`}`)
  if (u && (u.fiveHour !== null || u.week !== null)) p.kv('usage', `5h ${pct(u.fiveHour)} · week ${pct(u.week)}`)  // no reading: no line
  if (v.unleash) p.kv('worked', workedLine(settle(a?.stint, v.unleash), v.unleash))
  if (v.landed) {
    const words = v.packs.map((x) => v.landed![x.name] ?? ''), red = words.some((w) => w.includes('tests red'))
    p.kv('landed', `${words.filter((w) => w.startsWith('landed')).length} of ${approvedBuilds(v.packs).length}${red ? ' · tests red' : ''}`, { fg: red ? K.red : K.fg })
  }
  p.kv('context', `alpha ${pct(a?.contextPct)}`)
  if (a?.paused) p.kv('state', 'paused')
  return p.lines()
}

export function packLines(v: View | null, nowMs = Date.now(), W = 40, H = 0): Line[] {
  if (!v) return []
  const x = v.ok ? v.packs.find((y) => y.name === v.name) : undefined
  if (!x) return NO_RUN
  const p = Pane(W, H), { m, end } = p
  const l = { ...LIMITS, silentMin: v.silentMin ?? LIMITS.silentMin }
  const verdict = v.verdicts?.[x.name]
  head(p, `pack · ${x.name}`)

  p.section('STATUS')
  p.put(p.r, m, GLYPH[x.status], { fg: x.status === 'stuck' ? K.red : K.mid })
  p.put(p.r, m + 2, paneWord(x, false), { fg: K.hi, bold: true })
  if (x.contextPct !== null) p.right(p.r, end, `ctx ${x.contextPct}%`, { fg: K.fg })
  p.r++
  putDetail(p, m + 2, detail(x, verdict, nowMs, l))
  p.blank()

  p.section('BASELINE')
  p.kv('command', x.baseline?.command ?? '–')
  p.kv('result', x.baseline?.summary ?? '–')
  if (x.pinned) p.kv('pinned', x.pinned.slice(0, 7))
  p.blank()

  if (verdict) {
    p.section('LAST VERDICT', undefined, [[end, `round ${verdict.round} · ${verdict.approved ? 'approved' : 'rejected'}`]])
    for (const n of verdict.notes.split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 4)) p.put(p.r++, m, fit(n, end - m + 1), { fg: K.fg })
    p.blank()
  }

  if (x.cost) {
    p.section('COST')
    p.kv('spent', usd(costTotal(x.cost)))
    p.kv('pups', [x.cost.pups, models(x.cost)].filter((t) => t !== '').join(' · '))
  }

  // Pinned to the bottom: the one rule this session cannot break.
  p.r = Math.max(p.r + 1, p.H - 2)
  p.section('')
  p.kv('stop', STOP_LINE)
  return p.lines()
}

// Timer body and the only writer of the view. A broken run folder gives ok: false, never a throw.
export async function refresh($: Dollar): Promise<void> {
  const r = await getRole($)
  if (r.role === 'none' || !r.run) { await $.state.set(viewRef, null); return }
  let v: any = { role: r.role, ok: false, run: r.run, goal: '', name: r.name, alpha: null, packs: [] }
  try {
    const run = await readRun($, r.run)
    if (run) {
      const packs = r.role === 'alpha' ? await listPacks($, r.run) : [await readPack($, r.run, r.name ?? '')].filter((p) => p !== null)
      const verdicts: Record<string, Verdict> = {}
      for (const p of packs) { const d = await readVerdict($, r.run, p.name).catch(() => null); if (d) verdicts[p.name] = d }
      v = { ...v, ok: true, goal: run.goal, silentMin: limitsFor(run).silentMin, startedAt: run.createdAt, alpha: await readAlpha($, r.run), packs, verdicts, ...(run.landed ? { landed: run.landed } : {}), ...(readUnleash(run.unleash) ? { unleash: readUnleash(run.unleash)! } : {}) }
    }
  } catch { /* stays ok: false */ }
  await $.state.set(viewRef, v)
}

let timer: { cancel: () => void } | null = null
// Opens the pane for the role (nothing without one) and keeps the view fresh. Safe to call again.
export async function openPanes($: Dollar): Promise<void> {
  try {
    const r = await getRole($)
    if (r.role !== 'alpha' && r.role !== 'pack') return
    await refresh($)
    timer?.cancel()
    timer = $.clock.every(2000, () => { void refresh($).catch(() => {}) })
    void $.ui.open({ id: r.role === 'alpha' ? ALPHA_PANE : PACK_PANE, title: r.role === 'alpha' ? 'BLOODHOUND · ALPHA' : 'BLOODHOUND · PACK', backgroundColor: BG })
  } catch { /* the panes are optional */ }
}

// Stops the refresh, empties the view and closes both panes. Never throws.
export async function closePanes($: Dollar): Promise<void> {
  try { timer?.cancel() } catch { /* nothing to cancel */ }
  timer = null
  await $.state.set(viewRef, null).catch(() => {})
  for (const id of [ALPHA_PANE, PACK_PANE]) await $.ui.close({ id }).catch(() => {})
}

// An empty list (no role or view) draws nothing, not even the logo.
function paneBody($: Dollar, e: any, lines: Line[]) {
  const { Box, Text } = $.ui.resolve(e)
  if (!lines.length) return <Box flexDirection="column" />
  return (
    <Box flexDirection="column" backgroundColor={BG}>
      {lines.map((l, i) => (
        <Text key={String(i)}>{l.length ? l.map(([s, c, b], j) => <Text key={String(j)} color={c ?? undefined} bold={b || undefined}>{s}</Text>) : ' '}</Text>
      ))}
    </Box>
  )
}
// The dock is about 40 columns; a wider pane (inline) keeps a readable width instead of spreading the figures.
const widthOf = (e: any) => Math.min(56, Math.max(24, Number(e.props.bodyColumns) || 40))

export function registerPanes(on: On): void {
  on('ui.render', { component: 'Pane', requestId: ALPHA_PANE }, async ($, e) => {
    return paneBody($, e, alphaLines((await read($, view)) as View | null, await $.clock.now(), widthOf(e), e.props.scroll?.bodyRows ?? 0))
  })
  on('ui.render', { component: 'Pane', requestId: PACK_PANE }, async ($, e) => {
    return paneBody($, e, packLines((await read($, view)) as View | null, await $.clock.now(), widthOf(e), e.props.scroll?.bodyRows ?? 0))
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const v = (await read($, view)) as View | null
    if (!v || v.role !== 'alpha' || e.props.hasSurvey) return next(e)
    // The band is one slot for all mods: draw the other mod's band below ours instead of replacing it.
    // next(e) rejects only when nothing answers beneath (the test harness): the line still draws.
    const below = await next(e).catch(() => undefined)
    const { Box, Text } = $.ui.resolve(e)
    const mine = <Text dimColor>{v.ok ? summaryLine(v.packs, v.alpha) : 'no hunt'}</Text>
    return <Box flexDirection="column">{mine}{below}</Box>
  })
}
