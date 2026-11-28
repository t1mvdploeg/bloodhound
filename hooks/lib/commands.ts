import type { Register } from 'claude-code'
import { alphaAlive, summaryLine } from './rules'
import { slug as baseSlug, currentRun, limitsFor, listPacks, newPack, readAlpha, readPack, readRun, setCurrentRun, writeAlpha } from './runs'
import { getRole, setRole } from './role'
import { claim, esc, liveOwner, onDone, packActivate, tell } from './pack'
import { openPanes, statusWord } from './panes'

type On = Parameters<Register>[0]
type Dollar = any

export const NO_RUN = 'No bloodhound run is active.'
export const slug = (s: string) => baseSlug(s, 40)

export async function join($: Dollar, args: string): Promise<{ text: string }> {
  const run = await currentRun($)
  if (!run) return { text: NO_RUN }
  if ((await getRole($)).role !== 'none') return { text: 'This session already has a bloodhound role.' }
  const cwd: string = await $.session.cwd()
  const name = slug(args.trim() || cwd.split(/[\\/]/).filter(Boolean).pop() || '')
  if (!name) return { text: 'Give the pack a name: /bloodhound-join <name>.' }
  const old = await readPack($, run, name)
  if (await liveOwner($, old, run)) return { text: `Pack ${name} is already running in another session.` }
  await claim($, run, old ?? newPack(name)) // a registered pack file keeps its kind, fields and report
  await packActivate($)
  await openPanes($)
  const where = esc(cwd).split('\n').join(' ') // a folder name must not pose as a mod line
  await tell($, { run, name }, `[bloodhound] ${name} joined from ${where}. Send it a brief.`)
  return { text: `Joined run ${run} as ${name}. Wait for the alpha's brief.` }
}

export async function done($: Dollar, args: string): Promise<{ text: string }> {
  const r: any = await onDone($, { summary: args.trim() || 'signed off by the user', evidence: 'the user ran bloodhound-done' })
  return { text: r.result ?? r.deny }
}

export async function status($: Dollar): Promise<{ text: string }> {
  const r = await getRole($)
  const run = r.run ?? (await currentRun($))
  if (!run) return { text: NO_RUN }
  const packs = await listPacks($, run).catch(() => [])
  const alpha = await readAlpha($, run).catch(() => null)
  // Asked by the person, so the pane is placed at any width (unasked only from 144 columns).
  if (r.role !== 'none') await openPanes($)
  return { text: [summaryLine(packs, alpha), ...packs.map((p) => `${p.name}: ${statusWord(p)}`)].join('\n') }
}

export async function stop($: Dollar): Promise<{ text: string }> {
  const r = await getRole($)
  // The alpha stops its own run; any session may stop a run whose alpha is gone.
  const cur = await currentRun($)
  const run = r.role === 'alpha' ? r.run : cur && !alphaAlive((await readAlpha($, cur).catch(() => null))?.heartbeat ?? null, await $.clock.now(), limitsFor(await readRun($, cur))) ? cur : null
  if (!run) return { text: 'Only the alpha can stop the run.' }
  const packs = await listPacks($, run)
  const a = await readAlpha($, run)
  // An old heartbeat makes every pack see a dead alpha, so its stop gate lets go at once.
  if (a) await writeAlpha($, run, { ...a, heartbeat: new Date(0).toISOString() })
  await setCurrentRun($, null)
  for (const p of packs.filter((p) => p.sessionId))
    await $.session.send({ to: { sessionId: p.sessionId }, text: '[bloodhound] the run has ended. You are released.' }).catch(() => {})
  await setRole($, { role: 'none', run: null, name: null })
  // The register knows what was made; the alpha does the removing, so nothing is deleted unasked.
  const cleanup = [
    ...packs.filter((p) => p.kind === 'build' && p.cwd).flatMap((p) => [`git worktree remove ${p.cwd}`, `git branch -D bloodhound/${run}/${p.name}`]),
    ...packs.filter((p) => p.sessionId).map((p) => `session ${p.sessionId} (${p.name})`),
    'check git worktree list for worktrees claude --bg made',
    'restore worktree.bgIsolation if you changed it',
  ]
  return { text: [`Run ${run} ended. ${packs.length} pack released.`, 'Clean up:', ...cleanup].join('\n') }
}

const COMMANDS = [
  { name: 'bloodhound-join', description: 'Join the active bloodhound run as a pack session', argumentHint: '[name]' },
  { name: 'bloodhound-done', description: 'Sign this pack session off for review', argumentHint: '[summary]' },
  { name: 'bloodhound-status', description: 'Show the state of the bloodhound run' },
  { name: 'bloodhound-stop', description: 'End the bloodhound run (alpha only, or any session once the alpha is gone)' },
] as const

// Called from the one session.start hook in register.tsx.
export async function commandsStart($: Dollar): Promise<void> {
  for (const c of COMMANDS) await $.command.register(c).catch(() => {})
}

export function registerCommands(on: On): void {
  on('command.run', { command: 'bloodhound-join' }, ($, e) => join($, e.args))
  on('command.run', { command: 'bloodhound-done' }, ($, e) => done($, e.args))
  on('command.run', { command: 'bloodhound-status' }, ($) => status($))
  on('command.run', { command: 'bloodhound-stop' }, ($) => stop($))
}
