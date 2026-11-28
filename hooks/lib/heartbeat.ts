import type { Limits, PackFile } from './types'

type Notice = { name: string; text: string }

// Statuses where silence is expected: the alpha, the user or the pack itself is the one being waited on.
const QUIET = ['planned', 'approved', 'paused', 'handover', 'review', 'waiting']

// The one silence rule, shared with the pane: no progress for silentMin, in a status where the pack is the one to move.
export function silent(p: PackFile, nowMs: number, l: Limits): boolean {
  const last = Date.parse(p.lastProgressAt)
  return !QUIET.includes(p.status) && !Number.isNaN(last) && nowMs - last >= l.silentMin * 60_000
}

// One howl per silence: howlAt must be older than the last progress, so progress re-arms it.
export function howls(packs: PackFile[], nowMs: number, l: Limits): Notice[] {
  return packs.flatMap((p) => {
    const last = Date.parse(p.lastProgressAt)
    if (!silent(p, nowMs, l)) return []
    if (p.notified?.howlAt && Date.parse(p.notified.howlAt) >= last) return []
    return [{ name: p.name, text: `[bloodhound] howl: ${p.name} silent for ${Math.floor((nowMs - last) / 60_000)} min` }]
  })
}

export function startable(packs: PackFile[]): Notice[] {
  const approved = new Set(packs.filter((p) => p.status === 'approved').map((p) => p.name))
  return packs
    .filter((p) => p.status === 'planned' && p.dependsOn.length > 0 && !p.notified?.canStart && p.dependsOn.every((d) => approved.has(d)))
    .map((p) => ({ name: p.name, text: `[bloodhound] ${p.name} can start: ${p.dependsOn.join(', ')} approved` }))
}
