import { atom, read } from 'claude-code'
import type { PluginState, Register } from 'claude-code'
import type { AlphaFile, PackFile } from './types'
import { summaryLine } from './rules'
import { listPacks, readAlpha, readPack, readRun } from './runs'
import { getRole } from './role'

type On = Parameters<Register>[0]
type Dollar = any
type View = Omit<NonNullable<PluginState['watchdog']['view']>, 'alpha' | 'packs'> & { alpha: AlphaFile | null; packs: PackFile[] }

const ALPHA_PANE = 'watchdog-alpha'
const PACK_PANE = 'watchdog-pack'
const viewRef = { plugin: 'watchdog', key: 'view' } as const
const view = atom(viewRef, null)

export const STOP_LINE = 'stop: only after the done tool'

export function statusWord(p: PackFile): string {
  switch (p.status) {
    case 'working': return 'working'
    case 'waiting': return 'question for alpha'
    case 'review': return 'in review'
    case 'rejected': {
      const why = (p.lastFromAlpha ?? '').replace(/^\[watchdog\] rejected:?\s*/, '').slice(0, 40)
      return why ? `rejected: ${why}` : 'rejected'
    }
    case 'approved': return 'approved'
    case 'stuck': return 'stuck'
    case 'paused': return 'paused'
  }
}
const GLYPH: Record<PackFile['status'], string> = { working: '●', waiting: '◐', review: '◐', rejected: '✗', approved: '✓', stuck: '!', paused: '⏸' }
const ctx = (v: number | null) => (v === null ? '' : `  ctx ${v}%`)

// Pure view models: what the panes print, line by line.
export function alphaLines(v: View | null): string[] {
  if (!v) return []
  if (!v.ok) return ['no run']
  const needs = v.packs.filter((p) => p.status === 'stuck').map((p) => p.name)
  return [
    `run: ${v.run}`,
    summaryLine(v.packs, v.alpha) + (v.alpha?.paused ? ' · paused' : ''),
    ...v.packs.map((p) => `${GLYPH[p.status]} ${p.name}  ${statusWord(p)}${ctx(p.contextPct)}`),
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
      v = { ...v, ok: true, goal: run.goal, alpha: await readAlpha($, r.run), packs }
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
    void $.ui.open(r.role === 'alpha' ? { id: ALPHA_PANE, title: 'WATCHDOG · ALPHA' } : { id: PACK_PANE, title: 'WATCHDOG · PACK' })
  } catch { /* the panes are optional */ }
}

export function registerPanes(on: On): void {
  on('ui.render', { component: 'Pane', requestId: ALPHA_PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const lines = alphaLines((await read($, view)) as View | null)
    return <Box flexDirection="column">{lines.map((l, i) => <Text key={String(i)}>{l}</Text>)}</Box>
  })
  on('ui.render', { component: 'Pane', requestId: PACK_PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const lines = packLines((await read($, view)) as View | null)
    return <Box flexDirection="column">{lines.map((l, i) => <Text key={String(i)}>{l}</Text>)}</Box>
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const v = (await read($, view)) as View | null
    if (!v || v.role !== 'alpha' || e.props.hasSurvey) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return <Box><Text dimColor>{v.ok ? summaryLine(v.packs, v.alpha) : 'no run'}</Text></Box>
  })
}
