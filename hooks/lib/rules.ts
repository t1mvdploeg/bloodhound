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

// Pups' tool calls arrive in the pack's own session, so research tools keep a researching pack from looking silent.
export const isProgress = (tool: string): boolean => ['Edit', 'Write', 'NotebookEdit', 'Bash', 'Agent', 'Task', 'WebFetch', 'WebSearch', 'Read', 'Grep', 'Glob'].includes(tool)

export function stopDecision(p: PackFile, ctx: { alphaAlive: boolean; paused: boolean }, l: Limits = LIMITS):
  { kind: 'block'; reason: string } | { kind: 'release'; markStuck: boolean } {
  if (['waiting', 'review', 'approved', 'pups', 'handover'].includes(p.status) || ctx.paused || !ctx.alphaAlive || p.userStop)
    return { kind: 'release', markStuck: false }
  // The total cap ignores progress: a pack that answers every block with a command must still end up stuck.
  if ((p.totalBlocks ?? 0) >= l.maxTotalBlocks) return { kind: 'release', markStuck: true }
  if (p.blocksInRow >= l.maxBlocks && !p.progressSinceBlock) return { kind: 'release', markStuck: true }
  return { kind: 'block', reason: GATE_TEXT }
}

export const needsHandover = (contextPct: number | null, l: Limits = LIMITS): boolean =>
  contextPct !== null && contextPct >= l.handoverAt

export function summaryLine(packs: PackFile[], a: AlphaFile | null): string {
  const { fiveHour, week } = a?.usage ?? { fiveHour: null, week: null }
  const pct = (v: number | null) => (v === null ? '–' : `${v}%`)
  const usage = fiveHour === null && week === null ? 'usage –' : `5h ${pct(fiveHour)} · week ${pct(week)}`
  const stuck = packs.filter(p => p.status === 'stuck').length
  return `${packs.length} ${packs.length === 1 ? 'pack' : 'packs'} · ${stuck} ${stuck === 1 ? 'needs' : 'need'} you · ${usage}`
}
