import type { Register } from 'claude-code'
import { alphaAlive, rollCost, summaryLine } from './rules'
import { slug as baseSlug, SAFE_CWD, appendLog, currentRun, limitsFor, listPacks, newPack, readAlpha, readPack, readRun, readVerdict, runDir, setCurrentRun, writeAlpha } from './runs'
import { getRole, setRole } from './role'
import { claim, esc, liveOwner, me, onDone, packActivate, tell } from './pack'
import { closePanes, openPanes, statusWord } from './panes'
import { worktreeBranch, worktreeHead } from './git'
import { dirty } from './verify'
import { LANDED, landedWords } from './landed'
import { stopSession } from './sessions'
import { proofCard } from './proof'

type On = Parameters<Register>[0]
type Dollar = any

export const NO_RUN = 'No bloodhound hunt is active.'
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
  const pack = old ?? newPack(name) // a registered pack file keeps its kind, fields and report
  // A joined session often sits in the user's own folder: what lies there uncommitted is theirs, `done` must not ask for it.
  if (pack.kind === 'build' && !old) pack.dirtyAtJoin = (await dirty($, cwd)) ?? []
  await claim($, run, { ...pack, cwd: pack.cwd ?? cwd }) // the folder lets the mod check the worktree HEAD
  await packActivate($)
  await openPanes($)
  const where = esc(cwd).split('\n').join(' ') // a folder name must not pose as a mod line
  await tell($, { run, name }, `[bloodhound] ${name} joined from ${where}. Send it a brief.`)
  return { text: `Joined hunt ${run} as ${name}. Wait for the alpha's brief.` }
}

export async function done($: Dollar, args: string): Promise<{ text: string }> {
  // The user names no commit: it is the one the pack's folder is on.
  const m = await me($)
  const p = m && (await readPack($, m.run, m.name))
  const commit = p?.kind === 'build' && p.cwd ? await worktreeHead($, p.cwd) : null
  const r: any = await onDone($, { ...(commit ? { commit } : {}), summary: args.trim() || 'signed off by the user', evidence: 'the user ran bloodhound-done' })
  return { text: r.result ?? r.deny }
}

export async function status($: Dollar): Promise<{ text: string }> {
  const r = await getRole($)
  const run = r.run ?? (await currentRun($))
  if (!run) return { text: NO_RUN }
  const packs = await listPacks($, run).catch(() => [])
  const alpha = await readAlpha($, run).catch(() => null)
  // Asked by the person, so the pane is placed at any width (unasked only from 144 columns).
  if (r.role === 'alpha' || r.role === 'pack') await openPanes($)
  return { text: [summaryLine(packs, alpha), ...packs.map((p) => `${p.name}: ${statusWord(p)}`)].join('\n') }
}

export async function stop($: Dollar, note?: string): Promise<{ text: string; stopped: boolean }> {
  const r = await getRole($)
  // The alpha stops its own run; any session may stop a run whose alpha is gone.
  const cur = await currentRun($)
  // An old alpha (alpha.json names another session after a handover) is no alpha any more.
  const mine = r.role === 'alpha' && !!r.run && r.run === cur && (await readAlpha($, r.run).catch(() => null))?.sessionName === (await $.session.id())
  const run = mine ? r.run : cur && !alphaAlive((await readAlpha($, cur).catch(() => null))?.heartbeat ?? null, await $.clock.now(), limitsFor(await readRun($, cur))) ? cur : null
  if (!run) return { text: 'Only the alpha can stop the hunt.', stopped: false }
  const packs = await listPacks($, run)
  // The cost since the alpha's last tick (after a handover maybe its only reading); without a reading the last known cost stays.
  const usd = mine ? (await Promise.resolve().then(() => $.session.usage()).catch(() => null))?.cost?.usd ?? null : null
  const a = await readAlpha($, run)
  // An old heartbeat makes every pack see a dead alpha, so its stop gate lets go at once.
  if (a) await writeAlpha($, run, { ...a, heartbeat: new Date(0).toISOString(), ...(usd === null ? {} : { cost: rollCost(a.cost, usd, a.sessionName) }) })
  // Re-read: another session may have started a new run since.
  if ((await currentRun($)) === run) await setCurrentRun($, null)
  for (const p of packs.filter((p) => p.sessionId))
    await $.session.send({ to: { sessionId: p.sessionId }, text: '[bloodhound] the hunt has ended. You are released.' }).catch(() => {})
  // A released pack must never become an alpha: it stays retired.
  await setRole($, { role: ['pack', 'retired'].includes(r.role) ? 'retired' : 'none', run: null, name: null })
  await appendLog($, run, `${new Date(await $.clock.now()).toISOString()} run stopped${note ? ` (${note})` : ''}`).catch(() => {})
  await closePanes($)
  // Background sessions keep running (and keep their MCP servers and dev servers) until stopped: stop them here.
  // The daemon brings a killed one back with --resume; `claude stop` does not. Only what could not be stopped is listed.
  // Never this session: a pack that stops a run whose alpha is gone would end its own call.
  const self = await $.session.id()
  const left: string[] = []
  for (const p of packs) for (const s of new Set([...(p.oldSessions ?? []), ...(p.sessionId ? [p.sessionId] : [])]))
    if (s === self || !(await stopSession($, s).catch(() => false))) left.push(`session ${s} (${p.name})${/^[0-9a-f]{8}/i.test(s) && s !== self ? `: claude stop ${s.slice(0, 8)}` : ''}`)
  // The branch is read from the worktree: the alpha may have named it differently from bloodhound/<run>/<name>.
  const branches = new Map<string, string | null>()
  for (const p of packs) if (p.kind === 'build' && p.cwd) branches.set(p.name, await worktreeBranch($, p.cwd).catch(() => null))
  const SAFE_REF = /^[A-Za-z0-9_./-]+$/
  // Only the quick look: tests on the merged result are check_landed's, before the stop.
  const rf = await readRun($, run).catch(() => null)
  const landed = await landedWords($, rf, packs).catch(() => ({}) as Record<string, string>)
  const loose = Object.entries(landed).filter(([, w]) => w !== LANDED)
  // The words of check_landed also say whether the merged tests were green: they stand while the quick look agrees.
  const said = Object.fromEntries(Object.entries(landed).map(([n, w]) => [n, w === LANDED && rf?.landed?.[n]?.startsWith(LANDED) ? rf.landed[n]! : w]))
  const proof = `${await runDir($, run)}/proof.md`
  const proven = rf ? await Promise.resolve().then(async () => {
    const verdicts = Object.fromEntries(await Promise.all(packs.map(async (p) => [p.name, await readVerdict($, run, p.name).catch(() => null)] as const)))
    await $.fs.write(proof, proofCard({ ...rf, landed: said }, packs, verdicts, await readAlpha($, run).catch(() => null), new Date(await $.clock.now()).toISOString()))
    return true
  }).catch(() => false) : false
  // The register knows what was made; the alpha does the removing, so nothing is deleted unasked.
  const cleanup = [
    ...loose.map(([name, w]) => `NOT MERGED: ${name} (${packs.find((p) => p.name === name)!.pinned!.slice(0, 12)}): ${w}. Keep its worktree and branch${SAFE_CWD.test(packs.find((p) => p.name === name)!.cwd ?? '') ? ` (${packs.find((p) => p.name === name)!.cwd})` : ''} until the user knows where the work is`),
    // Only a plain path and name are printed as commands (nothing a shell would expand or end the quotes with).
    ...packs.filter((p) => p.kind === 'build' && !loose.some(([n]) => n === p.name) && p.cwd && SAFE_CWD.test(p.cwd) && /^[A-Za-z0-9_-]+$/.test(p.name)).flatMap((p) => {
      const b = branches.get(p.name)
      // Only a bloodhound branch is named, with -d: git keeps one that is not merged (round 2 of 0.8.0 kept such a branch by hand).
      // The note is a line of its own: text after the command reaches git as arguments in zsh or cmd.
      return [`git worktree remove "${p.cwd}"`, ...b && b.startsWith('bloodhound/') && SAFE_REF.test(b) && !b.includes('..') ? [`git branch -d ${b}`, `if git refuses ${b} as not merged: ask the user before deleting it`]
        : [b ? `${p.name} is on branch ${SAFE_REF.test(b) && !b.includes('..') ? b : '(unusual name)'}, not a bloodhound branch: ask the user before deleting it` : `git branch --list "bloodhound/*" (the branch of ${p.name} could not be read)`]]
    }),
    // Research and check packs share one worktree per hunt; git removes it without --force, but deletes ignored files in it silently.
    ...[...new Set(packs.filter((p) => p.kind !== 'build' && p.cwd && SAFE_CWD.test(p.cwd)).map((p) => p.cwd!.replace(/[\\/]+$/, '')))]
      .filter((c) => c.split(String.fromCharCode(92)).join('/').endsWith(`/.claude/worktrees/reports-${run}`))
      .map((c) => `move every report out of "${c}" into the project first, also unapproved or git-ignored ones (git deletes ignored files silently; overwrite nothing), then: git worktree remove "${c}"`),
    ...left,
    'check git worktree list for worktrees claude --bg made',
  ]
  return { text: [`Hunt ${run} ended. ${packs.length} pack${packs.length === 1 ? '' : 's'} released.`, 'Clean up:', ...cleanup, ...(proven ? [`Proof card: ${proof} (private names possible: read it before sharing).`] : [])].join('\n'), stopped: true }
}

const COMMANDS = [
  { name: 'bloodhound-join', description: 'Join the active bloodhound hunt as a pack session', argumentHint: '[name]' },
  { name: 'bloodhound-done', description: 'Sign this pack session off for review', argumentHint: '[summary]' },
  { name: 'bloodhound-status', description: 'Show the state of the bloodhound hunt' },
  { name: 'bloodhound-stop', description: 'End the bloodhound hunt (alpha only, or any session once the alpha is gone)' },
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
