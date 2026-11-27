import type { Register } from 'claude-code'
import { alphaAlive, summaryLine } from './rules'
import { currentRun, listPacks, newPack, readAlpha, readPack, setCurrentRun, writeAlpha, writePack } from './runs'
import { getRole, setRole } from './role'
import { esc, liveOwner, onDone, packActivate, tell } from './pack'
import { openPanes, statusWord } from './panes'

type On = Parameters<Register>[0]
type Dollar = any

export const NO_RUN = 'No watchdog run is active.'
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')

export async function join($: Dollar, args: string): Promise<{ text: string }> {
  const run = await currentRun($)
  if (!run) return { text: NO_RUN }
  if ((await getRole($)).role !== 'none') return { text: 'This session already has a watchdog role.' }
  const cwd: string = await $.session.cwd()
  const name = slug(args.trim() || cwd.split(/[\\/]/).filter(Boolean).pop() || '')
  if (!name) return { text: 'Give the pack a name: /watchdog-join <name>.' }
  if (await liveOwner($, await readPack($, run, name))) return { text: `Pack ${name} is already running in another session.` }
  await setRole($, { role: 'pack', run, name })
  await writePack($, run, { ...newPack(name), sessionId: await $.session.id() })
  await packActivate($)
  await openPanes($)
  const where = esc(cwd).split('\n').join(' ') // a folder name must not pose as a mod line
  await tell($, { run, name }, `[watchdog] ${name} joined from ${where}. Send it a brief.`)
  return { text: `Joined run ${run} as ${name}. Wait for the alpha's brief.` }
}

export async function done($: Dollar, args: string): Promise<{ text: string }> {
  const r: any = await onDone($, { summary: args.trim() || 'signed off by the user', evidence: 'the user ran watchdog-done' })
  return { text: r.result ?? r.deny }
}

export async function status($: Dollar): Promise<{ text: string }> {
  const r = await getRole($)
  const run = r.run ?? (await currentRun($))
  if (!run) return { text: NO_RUN }
  const packs = await listPacks($, run).catch(() => [])
  const alpha = await readAlpha($, run).catch(() => null)
  return { text: [summaryLine(packs, alpha), ...packs.map((p) => `${p.name}: ${statusWord(p)}`)].join('\n') }
}

export async function stop($: Dollar): Promise<{ text: string }> {
  const r = await getRole($)
  // The alpha stops its own run; any session may stop a run whose alpha is gone.
  const cur = await currentRun($)
  const run = r.role === 'alpha' ? r.run : cur && !alphaAlive((await readAlpha($, cur).catch(() => null))?.heartbeat ?? null, await $.clock.now()) ? cur : null
  if (!run) return { text: 'Only the alpha can stop the run.' }
  const packs = await listPacks($, run)
  const a = await readAlpha($, run)
  // An old heartbeat makes every pack see a dead alpha, so its stop gate lets go at once.
  if (a) await writeAlpha($, run, { ...a, heartbeat: new Date(0).toISOString() })
  await setCurrentRun($, null)
  for (const p of packs.filter((p) => p.sessionId))
    await $.session.send({ to: { sessionId: p.sessionId }, text: '[watchdog] the run has ended. You are released.' }).catch(() => {})
  await setRole($, { role: 'none', run: null, name: null })
  return { text: `Run ${run} ended. ${packs.length} pack released.` }
}

const COMMANDS = [
  { name: 'watchdog-join', description: 'Join the active watchdog run as a pack session', argumentHint: '[name]' },
  { name: 'watchdog-done', description: 'Sign this pack session off for review', argumentHint: '[summary]' },
  { name: 'watchdog-status', description: 'Show the state of the watchdog run' },
  { name: 'watchdog-stop', description: 'End the watchdog run (alpha only, or any session once the alpha is gone)' },
] as const

// Called from the one session.start hook in register.tsx.
export async function commandsStart($: Dollar): Promise<void> {
  for (const c of COMMANDS) await $.command.register(c).catch(() => {})
}

export function registerCommands(on: On): void {
  on('command.run', { command: 'watchdog-join' }, ($, e) => join($, e.args))
  on('command.run', { command: 'watchdog-done' }, ($, e) => done($, e.args))
  on('command.run', { command: 'watchdog-status' }, ($) => status($))
  on('command.run', { command: 'watchdog-stop' }, ($) => stop($))
}
