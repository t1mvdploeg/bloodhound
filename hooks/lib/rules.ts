import { LIMITS } from './types'
import type { Limits, PackFile, AlphaFile } from './types'

export const GATE_TEXT = 'You are not signed off. Keep working on your brief, ask the alpha with the ask_alpha tool, or sign off with the done tool.'

// null means unknown, never 0.
export function usageAction(fiveHour: number | null, week: number | null, l: Limits = LIMITS): 'ok' | 'no-new' | 'pause' {
  if ((fiveHour ?? 0) >= l.pause5hAt || (week ?? 0) >= l.pauseWeekAt) return 'pause'
  if ((fiveHour ?? 0) >= l.noNewAt) return 'no-new'
  return 'ok'
}

export function alphaAlive(heartbeat: string | null, nowMs: number, l: Limits = LIMITS): boolean {
  if (!heartbeat) return false
  const t = Date.parse(heartbeat)
  return !Number.isNaN(t) && nowMs - t < l.aliveMs
}

// Every tool call is progress except the ones that only shuffle notes (PowerShell and MCP tools count; pups' calls arrive in the pack's own session).
export const isProgress = (tool: string): boolean => !['TodoWrite', 'Skill', 'ToolSearch'].includes(tool)

export function stopDecision(p: PackFile, ctx: { alphaAlive: boolean; paused: boolean }, l: Limits = LIMITS):
  { kind: 'block'; reason: string } | { kind: 'release'; markStuck: boolean } {
  if (['waiting', 'review', 'approved', 'handover'].includes(p.status) || ctx.paused || !ctx.alphaAlive || p.userStop)
    return { kind: 'release', markStuck: false }
  // The total cap ignores progress: a pack that answers every block with a command must still end up stuck.
  if ((p.totalBlocks ?? 0) >= l.maxTotalBlocks) return { kind: 'release', markStuck: true }
  if (p.blocksInRow >= l.maxBlocks && !p.progressSinceBlock) return { kind: 'release', markStuck: true }
  return { kind: 'block', reason: `${GATE_TEXT} (Your pack status is ${p.status}.)` }
}

export const needsHandover = (contextPct: number | null, l: Limits = LIMITS): boolean =>
  contextPct !== null && contextPct >= l.handoverAt

export function summaryLine(packs: PackFile[], a: AlphaFile | null): string {
  const { fiveHour, week } = a?.usage ?? { fiveHour: null, week: null }
  const pct = (v: number | null) => (v === null ? '–' : `${v}%`)
  const usage = fiveHour === null && week === null ? 'usage –' : `5h ${pct(fiveHour)} · week ${pct(week)}`
  const stuck = packs.filter(p => p.status === 'stuck' || p.forUser || (p.status === 'waiting' && p.taste === 'asked')).length // same as the pane's NEEDS YOU, minus silence
  return `${packs.length} ${packs.length === 1 ? 'pack' : 'packs'} · ${stuck} ${stuck === 1 ? 'needs' : 'need'} you · ${usage}`
}

// Cost of a session is its own running total; a handover starts a new session at 0, so the old total moves to `before`.
// A cost without `session` (0.6.0 file, spawnOne) is adopted as it is: adding it would count a running session twice.
export function rollCost(old: { usd: number | null; before?: number; session?: string | null } | null | undefined, usd: number | null, session: string): { usd: number | null; before: number; session: string } {
  if (!old) return { usd, before: 0, session }
  const before = old.before ?? 0
  return { usd, before: old.session === undefined || old.session === session ? before : before + (old.usd ?? 0), session }
}
export function costTotal(c: { usd: number | null; before?: number } | null | undefined): number | null {
  if (!c || (c.usd == null && !c.before)) return null
  return (c.before ?? 0) + (c.usd ?? 0)
}
