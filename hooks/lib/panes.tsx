import { atom, read } from 'claude-code'
import type { PluginState, Register } from 'claude-code'
import { LIMITS, type AlphaFile, type PackFile } from './types'
import { summaryLine } from './rules'
import { silent } from './heartbeat'
import { limitsFor, listPacks, readAlpha, readPack, readRun } from './runs'
import { getRole } from './role'
import { LOGO_LARGE, LOGO_SMALL, type LogoLine } from './logo'

type On = Parameters<Register>[0]
type Dollar = any
type View = Omit<NonNullable<PluginState['bloodhound']['view']>, 'alpha' | 'packs'> & { alpha: AlphaFile | null; packs: PackFile[]; silentMin?: number }

const ALPHA_PANE = 'bloodhound-alpha'
const PACK_PANE = 'bloodhound-pack'
const viewRef = { plugin: 'bloodhound', key: 'view' } as const
const view = atom(viewRef, null)

export const STOP_LINE = 'stop: only after the done tool'

export function statusWord(p: PackFile): string {
  switch (p.status) {
    case 'working': return 'working'
    case 'waiting': return 'question for alpha'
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
const GLYPH: Record<PackFile['status'], string> = { working: '●', waiting: '◐', review: '◐', rejected: '✗', approved: '✓', stuck: '!', paused: '⏸', planned: '○', pups: '◎', handover: '↻' }
const ctx = (v: number | null) => (v === null ? '' : `  ctx ${v}%`)
// claude-sonnet-5-5 -> sonnet
const model = (m: string) => m.replace(/^claude-/, '').replace(/(-\d+)+$/, '')
const cost = (c: PackFile['cost']) => {
  if (!c) return ''
  const models = [...new Set(c.models.map(model))]
  return `${c.usd === null ? '–' : `$${c.usd.toFixed(2)}`} · ${c.pups} pups${models.length ? ` (${models.join(', ')})` : ''}`
}

// Pure view models: what the panes print, line by line.
export function alphaLines(v: View | null, nowMs = Date.now()): string[] {
  if (!v) return []
  if (!v.ok) return ['no run']
  const needs = v.packs.filter((p) => p.status === 'stuck').map((p) => p.name)
  const l = { ...LIMITS, silentMin: v.silentMin ?? LIMITS.silentMin }
  const quiet = v.packs.filter((p) => silent(p, nowMs, l)).map((p) => p.name)
  return [
    `run: ${v.run}`,
    summaryLine(v.packs, v.alpha) + (v.alpha?.paused ? ' · paused' : ''),
    ...v.packs.map((p) => `${GLYPH[p.status]} ${p.name}  ${statusWord(p)}${ctx(p.contextPct)}${p.cost ? `  ${cost(p.cost)}` : ''}`),
    ...(quiet.length ? [`howl: ${quiet.join(', ')}`] : []),
    `needs you: ${needs.join(', ') || 'nothing'}`,
  ]
}
export function packLines(v: View | null): string[] {
  if (!v) return []
  const p = v.ok ? v.packs.find((x) => x.name === v.name) : undefined
  if (!p) return ['no run']
  return [
    `brief: ${v.goal}`,
    `status: ${statusWord(p)}${p.contextPct === null ? '' : ` · ctx ${p.contextPct}%`}`,
    `checks: ${p.checks.length ? p.checks.map((c) => `${c.name} ${c.ok ? '✓' : '✗'}`).join('  ') : '–'}`,
    `baseline: ${p.baseline ? `${p.baseline.command} → ${p.baseline.summary}` : '–'}`,
    ...(p.pinned ? [`pinned: ${p.pinned.slice(0, 7)}`] : []),
    ...(p.cost ? [`cost: ${cost(p.cost)}`] : []),
    `last from alpha: ${p.lastFromAlpha ? `"${p.lastFromAlpha.slice(0, 80)}"` : '–'}`,
    STOP_LINE,
  ]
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
      v = { ...v, ok: true, goal: run.goal, silentMin: limitsFor(run).silentMin, alpha: await readAlpha($, r.run), packs }
    }
  } catch { /* stays ok: false */ }
  await $.state.set(viewRef, v)
}

let timer: { cancel: () => void } | null = null
// Opens the pane for the role (nothing without one) and keeps the view fresh. Safe to call again.
export async function openPanes($: Dollar): Promise<void> {
  try {
    const r = await getRole($)
    if (r.role === 'none') return
    await refresh($)
    timer?.cancel()
    timer = $.clock.every(2000, () => { void refresh($).catch(() => {}) })
    void $.ui.open(r.role === 'alpha' ? { id: ALPHA_PANE, title: 'BLOODHOUND · ALPHA' } : { id: PACK_PANE, title: 'BLOODHOUND · PACK' })
  } catch { /* the panes are optional */ }
}

// Inline above the prompt rows are scarce, so the large logo only goes in a dock wide enough for it.
export function logoFor(placement: 'dock' | 'inline', columns: number): LogoLine[] {
  return placement === 'dock' && columns >= 42 ? LOGO_LARGE : LOGO_SMALL
}
function paneBody($: Dollar, e: any, lines: string[]) {
  const { Box, Text } = $.ui.resolve(e)
  if (!lines.length) return <Box flexDirection="column" />  // no role or view: nothing, not even the logo
  const logo = logoFor(e.props.placement, e.props.bodyColumns)
  return (
    <Box flexDirection="column">
      {logo.map((runs, i) => <Text key={`l${i}`}>{runs.map(([s, c], j) => <Text key={String(j)} color={c ?? undefined}>{s}</Text>)}</Text>)}
      <Text><Text bold>bloodhound</Text></Text>
      <Text> </Text>
      {lines.map((l, i) => <Text key={String(i)}>{l}</Text>)}
    </Box>
  )
}

export function registerPanes(on: On): void {
  on('ui.render', { component: 'Pane', requestId: ALPHA_PANE }, async ($, e) => {
    return paneBody($, e, alphaLines((await read($, view)) as View | null, await $.clock.now()))
  })
  on('ui.render', { component: 'Pane', requestId: PACK_PANE }, async ($, e) => {
    return paneBody($, e, packLines((await read($, view)) as View | null))
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const v = (await read($, view)) as View | null
    if (!v || v.role !== 'alpha' || e.props.hasSurvey) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return <Box><Text dimColor>{v.ok ? summaryLine(v.packs, v.alpha) : 'no run'}</Text></Box>
  })
}
