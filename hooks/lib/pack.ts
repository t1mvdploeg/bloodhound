import type { Register } from 'claude-code'
import type { PackFile } from './types'
import { alphaAlive, isProgress, rollCost, stopDecision, usageAction } from './rules'
import { appendLog, currentRun, limitsFor, listPacks, modelsFor, modifyJson, modifyPack, newPack, readAlpha, readPack, readRun, readVerdict, root, runDir, safeId, writePack } from './runs'
import { getRole, setRole } from './role'
import { CHECK_RULES, PACK_RULES, PAUSE_LINE, RESEARCH_RULES, SCREEN_RULE, TASTE_ASKED, TASTE_OPEN } from './prompts'
import { sourceGaps, sourcesPath } from './research'
import { openPanes } from './panes'
import { worktreeHead } from './git'
import { absIn, changedFiles, dirty, isAbs } from './verify'
import { conflictLines } from './landed'
import { leave, liveSessions } from './sessions'
import { findingGaps, findingsPath, goodBelow, IMAGE, insideDir } from './check'

type On = Parameters<Register>[0]
// Loose on purpose (like runs.ts): the functions are tested with an in-memory `$`.
type Dollar = any
type Me = { run: string; name: string }

type Res = Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }>
export const ASK = 'mcp__bloodhound__ask_alpha'
export const DONE = 'mcp__bloodhound__done'
export const CHECKPOINT = 'mcp__bloodhound__checkpoint'
export const BASELINE = 'mcp__bloodhound__baseline'
export const HANDOVER = 'mcp__bloodhound__handover'

// null unless this session is a pack session of a run.
export async function me($: Dollar): Promise<Me | null> {
  const r = await getRole($)
  if (r.role !== 'pack' || !r.run || !r.name) return null
  // A stopped or replaced run releases its packs: no pack rules, and no way into another run's alpha.
  // Two clean reads must agree: a failed or torn read of `current` must not drop the role for good.
  const ended = async () => { const t = await $.fs.read(`${await root($)}/current`).catch(() => undefined); return t !== undefined && (t.trim() || null) !== r.run }
  if ((await ended()) && (await ended())) { await setRole($, { role: 'retired', run: null, name: null }); return null }
  // A handover gives the pack file to a fresh session: the old one is no pack any more.
  const sid = (await readPack($, r.run, r.name))?.sessionId
  if (sid && sid !== (await $.session.id())) { await setRole($, { role: 'retired', run: null, name: null }); return null }
  return { run: r.run, name: r.name }
}

// The own session id goes into the pack file before the role is set, or me() would drop this session.
// A pack taken over from another session does not inherit its open question: `waiting` would open the stop gate
// for the new session before it did anything (live test 20261218-2202).
// The session it replaces goes to oldSessions, so stop_run also stops a stray that still runs.
export async function claim($: Dollar, run: string, p: PackFile): Promise<void> {
  const sid = await $.session.id()
  const write = (x: PackFile): PackFile => {
    const other = !!x.sessionId && x.sessionId !== sid
    return { ...x, sessionId: sid, updatedAt: new Date().toISOString(),
      ...(other ? { oldSessions: [...new Set([...(x.oldSessions ?? []), x.sessionId!])] } : {}),
      ...(other && x.status === 'waiting' ? { status: 'working' as const, question: null, ...(x.parked ? {} : { forUser: null }) } : {}) }
  }
  // A pack file that is not there yet (bloodhound-join) is written as given.
  if (await readPack($, run, p.name)) await modifyPack($, run, p.name, (x) => write({ ...p, ...x, cwd: x.cwd ?? p.cwd }))
  else await writePack($, run, write(p))
  await setRole($, { role: 'pack', run, name: p.name })
}

// Locked: a tick that read the file before a `done` must not write the old status back over it (run 20261218-0605).
async function update($: Dollar, m: Me, patch: (p: PackFile) => Partial<PackFile>): Promise<void> {
  await modifyJson<PackFile>($, `${await runDir($, m.run)}/pack/${safeId(m.name, 'pack name')}.json`, (p) => p && { ...p, ...patch(p), updatedAt: new Date().toISOString() })
}

// Pack or user text must never carry the mod's prefix: normalise line breaks and defuse every occurrence.
const BREAKS = ['\r\n', '\r', ' ', ' ', '\u0085']
export const esc = (t: string): string => BREAKS.reduce((s, b) => s.split(b).join('\n'), String(t)).replace(/\[bloodhound\]/gi, '(bloodhound)')

// A commit is a full object id (SHA-1 or SHA-256): a short one could match more than one commit.
export const isFullHash = (c: string): boolean => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(c)
export const BAD_COMMIT = 'bloodhound: give the full commit hash (git rev-parse HEAD).'

// A pack file is owned while another session wrote to it within the alive window (the pack tick refreshes it every 30 s).
export async function liveOwner($: Dollar, p: PackFile | null, run: string): Promise<boolean> {
  if (!p?.sessionId || p.status === 'handover' || !(Date.now() - Date.parse(p.updatedAt) < limitsFor(await readRun($, run)).aliveMs)) return false
  return p.sessionId !== (await $.session.id())
}

// No alpha.json (or no sessionName) means nobody to tell: skip, never crash.
export async function tell($: Dollar, m: Me, text: string): Promise<void> {
  const a = await readAlpha($, m.run)
  if (a?.sessionName) await $.session.send({ to: { sessionId: a.sessionName }, text }).catch(() => {})
}

// Messages from the alpha that this pack has not been shown: `seenAt` is the time of the newest one it has.
const unseen = (p: PackFile | null) => (p?.alphaMessages ?? []).filter((x) => x.at > (p?.seenAt ?? ''))
const markSeen = ($: Dollar, m: Me, list: { at: string }[]) => update($, m, () => ({ seenAt: list.at(-1)!.at }))

export async function compose($: Dollar, e: any, next: any) {
  const r = await next(e)
  const m = await me($)
  if (!m && refused && (await getRole($)).role === 'none') return { ...r, sections: [...r.sections, { id: 'bloodhound:pack-rules', text: `This folder belongs to bloodhound pack ${refused.name}, but session ${refused.owner} holds that pack, so you are not the pack. Change nothing, tell the user this, and stop. The alpha has been told.`, scope: 'session' }] }
  if (!m) return r
  const p = await readPack($, m.run, m.name)
  const fresh = unseen(p)
  // shortcut: a pup's prompt counts as shown too; a `/context` render (analysis) sends nothing and does not.
  if (fresh.length && !e.traits?.includes('analysis')) await markSeen($, m, fresh).catch(() => {})
  const paused = p?.status === 'paused' || !!(await readAlpha($, m.run))?.paused
  // Verdict notes and tell_pack text reach the pack here (a trusted channel): the wake messages carry no content.
  const list = p?.alphaMessages?.length ? p.alphaMessages : p?.alphaMessage ? [{ at: '', text: p.alphaMessage }] : []
  const message = list.length ? `\nMessages from the alpha, oldest first (a later one wins where they differ):${list.map((x) => `\n- ${x.at ? `${esc(x.at)}: ` : ''}${esc(x.text).split('\n').join('\n  ')}`).join('')}` : '' // indented: a line in a message cannot pose as an entry
  const verdict = p?.lastFromAlpha ? `\nLast verdict notes from the alpha: ${esc(p.lastFromAlpha)}\n(run ${m.run}, verdict file ${await runDir($, m.run)}/verdicts/${m.name}.json)` : ''
  // The submitted notice waits for the turn to end; this line also reaches a pack that works in one long turn.
  const handover = p?.notified?.handover && HANDOVER_FROM.includes(p.status) ? `\nYour context is filling up. Now, before anything else, write a handover to ${await runDir($, m.run)}/pack/${m.name}-handover.md (state, what is done, what is next), then call the handover tool with that path.` : ''
  const text = (p?.kind === 'research' ? RESEARCH_RULES : p?.kind === 'check' ? CHECK_RULES.replace('{review}', modelsFor(await readRun($, m.run).catch(() => null)).review) : PACK_RULES) + (p?.evidence === 'screens' ? `\n${SCREEN_RULE}` : '') + (p?.taste === 'open' ? `\n${TASTE_OPEN}` : p?.taste === 'asked' ? `\n${TASTE_ASKED}` : '') + verdict + message + (paused ? `\n${PAUSE_LINE}` : '') + handover
  return { ...r, sections: [...r.sections, { id: 'bloodhound:pack-rules', text, scope: 'session' }] }
}

export async function onStop($: Dollar, e: any, next: any) {
  const m = await me($)
  if (!m) return next(e)
  const p = await readPack($, m.run, m.name)
  if (!p) return next(e)
  // Waiting for the user's eye is no idling, whatever a message in between did to the status.
  if (p.taste === 'asked') return next(e)
  // Pups wake this session later: a pack waiting for them is working, so no block and no block count.
  const pups = (await $.agent.list().catch(() => [])).some((a: any) => ['pending', 'running', 'waiting'].includes(a.status))
  if (pups) return next(e)
  // Background tasks and crons release the gate too, but the block still counts: a pack that idles behind a watcher forever ends up stuck.
  const watching = !!(e.background_tasks?.length || e.session_crons?.length)
  const alpha = await readAlpha($, m.run)
  // A run that ended (or was replaced) releases the pack, whatever the old heartbeat says.
  const ended = (await currentRun($)) !== m.run
  const l = limitsFor(await readRun($, m.run))
  const d = stopDecision(p, { alphaAlive: !ended && alphaAlive(alpha?.heartbeat ?? null, await $.clock.now(), l), paused: p.status === 'paused' || !!alpha?.paused }, l)
  if (d.kind === 'block') {
    await update($, m, (x) => ({ blocksInRow: x.blocksInRow + 1, totalBlocks: (x.totalBlocks ?? 0) + 1, progressSinceBlock: false, background: watching }))
    // The gate can say "rejected" before the notes message arrives, so it carries them itself.
    // The same for a look: the verdict may land while the pack is still ending its turn (live test 0.15.0).
    const notes = !p.lastFromAlpha ? '' : p.status === 'rejected' ? `\nNotes from the alpha: ${esc(p.lastFromAlpha)}`
      : p.taste === 'open' ? `\nYour screen was rejected, make a new one. Notes: ${esc(p.lastFromAlpha)}` : p.taste === 'approved' ? '\nYour screen was approved: build the rest.' : ''
    return watching ? next(e) : { ...(await next(e)), block: d.reason + notes }
  }
  if (d.markStuck && p.status !== 'stuck') { // once per stuck episode
    await update($, m, () => ({ status: 'stuck' }))
    // The alpha tick does not announce stuck again; the reason depends on which cap hit.
    const why = (p.totalBlocks ?? 0) >= l.maxTotalBlocks ? `the stop gate sent it back ${l.maxTotalBlocks} times in total` : `blocked ${l.maxBlocks} times without progress`
    await tell($, m, `[bloodhound] ${m.name} is stuck and needs a decision: ${why}.`)
  }
  return next(e)
}

// shortcut: any git call that makes a commit (also in a chain or with -C/-c); `--abort` and friends reopen too. Upgrade when that bites.
const ARG = String.raw`(?:"[^"]*"|'[^']*'|[^\s"'])+` // one shell word, quotes allowed inside: key="a b"
const NEW_COMMIT = new RegExp(String.raw`\bgit(?:\.exe)?(?:\s+(?:-[Cc]\s+${ARG}|--[\w-]+=${ARG}|--(?:git-dir|work-tree)\s+${ARG}|--no-pager|-P))*\s+(?:commit|cherry-pick|merge|rebase|revert|pull|am|reset)(?![\w-])`)

export async function onProgress($: Dollar, e: any, next: any) {
  const r = await next(e)
  const m = isProgress(e.tool) ? await me($) : null
  if (!m) return r
  // Any commit-capable command reopens a reviewed pack: neither its output nor its exit status proves no commit was made.
  const cmd = String(e.command ?? '')
  const committed = ['Bash', 'PowerShell', 'Monitor'].includes(e.tool) && NEW_COMMIT.test(cmd)
  const p = await readPack($, m.run, m.name)
  const was = p?.status
  // The text check misses a commit made any other way (alias, script, editor): the worktree HEAD must still be the reviewed commit.
  const want = (was === 'approved' ? p?.pinned : p?.signedCommit)?.toLowerCase()
  const gated = was === 'approved' || was === 'review'
  const reopen = gated && (committed || (p?.kind === 'build' && !!p.cwd && !!want && (await worktreeHead($, p.cwd)) !== want))
  await update($, m, () => ({ progressSinceBlock: true, blocksInRow: 0, background: false, lastStep: e.tool, lastProgressAt: new Date().toISOString(), ...(reopen ? { status: 'working' as const } : {}) }))
  if (reopen) await tell($, m, `[bloodhound] ${m.name} committed after ${was === 'approved' ? 'approval' : 'sign-off'}: a new sign-off is needed`)
  return r
}

// A run event in log.md: `<ISO time> <event>`. Text is escaped, on one line, cut at 120; a failing write never fails the tool.
const oneLine = (t: string): string => esc(t).split(String.fromCharCode(10)).join(' ').slice(0, 120)
async function logEvent($: Dollar, m: Me, event: string): Promise<void> {
  await appendLog($, m.run, `${new Date(await $.clock.now()).toISOString()} ${m.name} ${event}`).catch(() => {})
}

export async function onAsk($: Dollar, e: any) {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  const question = String(e.question ?? '')
  // A question after done keeps the sign-off: going back to waiting would close the stop gate on a pack that is finished.
  let signed: string | null = null
  await update($, m, (p) => { signed = ['review', 'approved'].includes(p.status) ? p.status : null; return { ...(signed ? {} : { status: 'waiting' as const }), question, forUser: null, parked: false } })
  const keep = !!signed
  await logEvent($, m, 'asked the alpha')
  await tell($, m, `[bloodhound] question from ${m.name}: ${esc(question)}`)
  return { result: keep ? `Sent to the alpha. You are still signed off (status ${signed}). Stop here; the answer will wake you.` : 'Sent to the alpha. Stop here; the answer will wake you.' }
}

// A research pack is done only when its sources file covers every field of every item. The user's bloodhound-done comes through here too.
async function researchGaps($: Dollar, p: PackFile): Promise<string[]> {
  if (!p.report) return ['no report path registered for this pack']
  const norm = (s: string) => s.split(String.fromCharCode(92)).join('/').replace(/\/+/g, '/')
  const path = norm([p.cwd, sourcesPath(p.report)].filter(Boolean).join('/'))
  const raw = await $.fs.read(path).catch(() => null)
  const gaps = sourceGaps(raw, p.fields, path)
  // A `claude --bg` worktree: the report landed in the session's folder, not in the project.
  const here = raw === null ? norm(String(await $.session.cwd())) : ''
  const root = norm(p.cwd ?? '')
  return here && root && here.replace(/\/$/, '') !== root.replace(/\/$/, '')
    ? [...gaps, `this session runs in ${here}, but the report belongs in ${norm(`${root}/${p.report}`)}`] : gaps
}

// What is missing from the test result a build pack gives with `done`. [] when the pack has no verify command.
export function testGaps(p: PackFile, tests: unknown, commit: string | null): string[] {
  if (!p.verify) return []
  const t = tests as { command?: unknown; commit?: unknown; passed?: unknown } | null | undefined
  if (!t || typeof t !== 'object') return ['tests missing: run ' + p.verify + ' and pass the result in tests']
  const gaps: string[] = []
  if (t.command !== p.verify) gaps.push(`tests.command is not ${p.verify}`)
  const tc = typeof t.commit === 'string' ? t.commit : ''
  if (!isFullHash(tc) || !commit || tc.toLowerCase() !== commit.toLowerCase()) gaps.push('tests.commit is not the signed commit (full hash)')
  if (t.passed !== true) gaps.push('tests did not pass')
  return gaps
}

// A pack with evidence 'screens' must name existing screenshot files. Paths are relative to the pack's cwd.
export async function screenGaps($: Dollar, p: PackFile, screens: unknown): Promise<string[]> {
  if (p.evidence !== 'screens') return []
  const list = Array.isArray(screens) ? screens.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []
  if (!list.length) return ['no screenshots']
  const norm = (s: string) => s.split(String.fromCharCode(92)).join('/').replace(/\/+/g, '/')
  const root = norm(p.cwd ?? String(await $.session.cwd()))
  const gaps: string[] = []
  // A check pack's screenshots are images in its own report folder: not its report text, not a temp file that goes away.
  const report = norm(String(p.report ?? ''))
  const folder = p.kind === 'check' && report.includes('/') ? `${root.replace(/\/$/, '')}/${report.replace(/\/[^/]*$/, '')}` : null
  for (const f of list) {
    const n = norm(f)
    const abs = /^([a-z]:)?\//i.test(n) ? n : `${root.replace(/\/$/, '')}/${n}`
    if (p.kind === 'check' && !(folder && IMAGE.test(n) && !n.split('/').includes('..') && insideDir(abs, folder))) { gaps.push(`not a screenshot in the report folder: ${f}`); continue }
    // stat, not read: a read rejects files over 4 MiB.
    const ok = await $.fs.stat(abs).then((t: any) => t.kind === 'file' && t.size > 0, () => false)
    if (!ok) gaps.push(`screenshot not found: ${f}`)
  }
  return gaps
}

// A check pack is done when its findings file has no gaps, each finding had its own pup, and the project did not move under it.
async function checkGaps($: Dollar, p: PackFile): Promise<{ gaps: string[]; evidence: string[] }> {
  const path = `${String(p.cwd ?? '')}/${findingsPath(String(p.report ?? ''))}`.split(String.fromCharCode(92)).join('/')
  const raw = await $.fs.read(path).catch(() => null)
  const gaps = findingGaps(raw, path, { screens: p.evidence === 'screens' })
  const items: any[] = (() => { try { const i = JSON.parse((raw ?? '').replace(/^\uFEFF/, '')).items; return Array.isArray(i) ? i : [] } catch { return [] } })()
  const pups = (p.cost?.pups ?? 0) - (p.pupsAtStart ?? 0) // only pups started since the (re-)registration count
  if (pups < items.length) gaps.push(`confirm each finding with its own pup (${items.length} finding${items.length === 1 ? '' : 's'}, ${pups} pup${pups === 1 ? '' : 's'})`)
  if (p.headAtStart) {
    const head = p.cwd ? await worktreeHead($, p.cwd) : null
    if (!head) gaps.push('could not read the HEAD of this folder')
    else if (head !== p.headAtStart.toLowerCase()) gaps.push(`HEAD moved from ${p.headAtStart} to ${head} in ${p.cwd} during the check. Ask the alpha; do not change it yourself.`)
  }
  return { gaps, evidence: items.map((i) => i?.evidence).filter((x) => typeof x === 'string') }
}

// A hunt from before 0.15 may hold a folder relative to the project; from inside the worktree that is the session's own.
async function folder($: Dollar, p: PackFile): Promise<string | null> {
  return !p.cwd || isAbs(p.cwd) ? p.cwd : String(await $.session.cwd())
}

// What git and the session say about a build pack's sign-off, before any model looks at it. A pack without a folder
// (it cannot be approved either) and one whose start is unknown (bloodhound-join, a hunt from before 0.15) skip what cannot be told.
async function buildGaps($: Dollar, p: PackFile, e: any): Promise<string[]> {
  const gaps: string[] = []
  if (p.taste && p.taste !== 'approved') gaps.push(p.taste === 'asked' ? 'the user has not judged your screen yet: wait for the verdict' : "taste stop: call checkpoint({ piece: 'taste', evidence, screens }) with one screen first")
  const busy = (await Promise.resolve().then(() => $.agent.list()).catch(() => [])).filter((a: any) => ['pending', 'running'].includes(a.status)).length
  if (busy) gaps.push(`${busy} pup${busy === 1 ? ' is' : 's are'} still running: wait until ${busy === 1 ? 'it ends' : 'they end'}`)
  const cwd = await folder($, p)
  const commit = isFullHash(String(e.commit ?? '')) ? String(e.commit).toLowerCase() : null
  if (!cwd || !commit) return gaps // a missing or short commit is refused by onDone itself
  const head = await worktreeHead($, cwd)
  if (head !== commit) gaps.push(head ? `the worktree is on ${head}, not on the commit you sign off` : `could not read the HEAD of ${cwd}`)
  const left = (await dirty($, cwd))?.filter((l) => !p.dirtyAtJoin?.includes(l))
  if (!left) gaps.push(`git status failed in ${cwd}`)
  else if (left.length) gaps.push(`uncommitted work (yours: commit it, remove it or git-ignore it; not yours: leave it and use ask_alpha): ${left.slice(0, 8).map((l) => esc(l.trim())).join(', ')}${left.length > 8 ? ` and ${left.length - 8} more` : ''}`)
  if (p.startCommit && !String(e.noChange ?? '').trim() && (await changedFiles($, cwd, p.startCommit, commit))?.length === 0) gaps.push('nothing changed since the commit you started from: pass noChange with the reason if that is right')
  return gaps
}

// Files that never change what a screen shows: images themselves, docs and tests.
const NO_SCREEN = /\.(?:png|jpe?g|webp|md)$|(?:^|\/)(?:tests?|__tests__|e2e)\/|\.(?:test|spec)\.\w+$/i
// A changed file newer than a screenshot may show another screen than the one built. Only a warning: the file may not
// touch the screen at all. The commit time says nothing, screenshots are mostly taken before the commit.
async function staleScreens($: Dollar, p: PackFile, screens: unknown, commit: unknown): Promise<string> {
  const cwd = await folder($, p)
  if (!cwd || !p.startCommit || !Array.isArray(screens) || !screens.length || !isFullHash(String(commit ?? ''))) return ''
  const at = async (f: string): Promise<number | null> => (await Promise.resolve().then(() => $.fs.stat(absIn(cwd, f))).catch(() => null))?.mtimeMs ?? null
  const files = ((await changedFiles($, cwd, p.startCommit, String(commit))) ?? []).filter((f) => !NO_SCREEN.test(f)).slice(0, 500)
  let newest = 0, name = ''
  for (const f of files) { const t = await at(f); if (t && t > newest) { newest = t; name = f } }
  const old: string[] = []
  for (const s of screens) { const t = typeof s === 'string' ? await at(s) : null; if (t && t < newest) old.push(s) }
  return old.length ? `\nWarning: older than the last change (${esc(name)}): ${old.slice(0, 5).map(esc).join(', ')}` : ''
}

export async function onDone($: Dollar, e: any) {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  if (e.agentId) return { deny: 'bloodhound: a pup does not sign off; report to the pack session that started you.' }
  const p = await readPack($, m.run, m.name)
  // Refused once for a message that arrived after the last prompt; marking it shown lets the next done through.
  // Before the gaps: the message may change what is still missing.
  const missed = p?.status === 'review' ? [] : unseen(p)
  if (missed.length) {
    await markSeen($, m, missed)
    return { deny: `bloodhound: not done yet, the alpha wrote to you and you have not seen it. Act on it, then call done again.\n${missed.map((x) => `- ${esc(x.text)}`).join('\n')}` }
  }
  // One list of gaps; later checks append here.
  const gaps = p?.kind === 'research' ? await researchGaps($, p) : []
  if (p?.kind === 'build') gaps.push(...testGaps(p, e.tests, e.commit ? String(e.commit) : null), ...(await buildGaps($, p, e)))
  const found = p?.kind === 'check' ? await checkGaps($, p) : null
  if (found) gaps.push(...found.gaps)
  // Screenshots come from the findings; a clean flow passes them with done, so a green qa flow still shows proof.
  if (p) gaps.push(...(await screenGaps($, p, found?.evidence.length ? found.evidence : e.screens)))
  if (gaps.length) {
    const lines = [...gaps.slice(0, 20), ...(gaps.length > 20 ? [`and ${gaps.length - 20} more`] : [])]
    return { deny: `bloodhound: not done, gaps:\n${lines.map((g) => `- ${g}`).join('\n')}` }
  }
  // The alpha may have missed the first sign-off (or asked for extra work): wake it again, with fixed text (no new claims).
  if (p?.status === 'review') {
    await tell($, m, `[bloodhound] ${m.name} is still waiting for your review (commit ${p.signedCommit ? esc(p.signedCommit) : 'none'}).`)
    return { result: 'Already waiting for review; the alpha was reminded.' }
  }
  if (e.commit && !isFullHash(String(e.commit))) return { deny: BAD_COMMIT }
  await update($, m, (cur) => ({ status: 'review', blocksInRow: 0, question: null, ...(cur.parked ? {} : { forUser: null }), signedCommit: e.commit ? String(e.commit) : null }))
  await logEvent($, m, `signed off (commit ${e.commit ? oneLine(String(e.commit)) : 'none'})`)
  const stale = p?.evidence === 'screens' && p.kind === 'build' ? await staleScreens($, p, e.screens, e.commit) : ''
  await tellSignOff($, m, p, e, stale + (p?.kind === 'build' && e.commit ? await clashes($, m, p, String(e.commit)) : ''))
  return { result: 'Signed off. Stop here; the alpha will review.' }
}

// The merge tried out against every other finished build pack: told now, not on the day of the merge. It holds nothing up.
async function clashes($: Dollar, m: Me, p: PackFile, commit: string): Promise<string> {
  const cwd = await folder($, p)
  const others = (await listPacks($, m.run).catch(() => [])).filter((x) => x.name !== p.name && x.kind === 'build')
    .flatMap((x) => { const c = x.status === 'approved' ? x.pinned : x.status === 'review' ? x.signedCommit : null; return c ? [{ name: x.name, commit: c }] : [] })
  if (!cwd || !others.length) return ''
  const r = await conflictLines($, cwd, commit, others)
  if (r.old) await logEvent($, m, 'conflict check skipped: this git has no merge-tree --write-tree (2.38 or newer)')
  return r.lines.map((l) => `\nWarning: ${esc(l)}`).join('')
}

async function tellSignOff($: Dollar, m: Me, p: PackFile | null, e: any, warning: string): Promise<void> {
  const commit = e.commit ? `\nCommit: ${esc(e.commit)}` : ''
  const base = p?.baseline ? `\nBaseline: ${esc(p.baseline.command)} → ${esc(p.baseline.summary)}` : ''
  await tell($, m, `[bloodhound] ${m.name} signed off for review.\nSummary: ${esc(e.summary)}\nEvidence: ${esc(e.evidence)}${commit}${base}${p?.kind === 'build' && String(e.noChange ?? '').trim() ? `\nNo change: ${esc(e.noChange)}` : ''}${warning}`)
}

// A build pack names the commit it signs off, so the verdict can pin it. (The user's bloodhound-done command calls onDone directly.)
const NEEDS_COMMIT = { deny: 'bloodhound: a build pack must give the commit: pass commit.' }
async function lacksCommit($: Dollar, e: any): Promise<boolean> {
  const m = await me($)
  return !!m && !e.commit && (await readPack($, m.run, m.name))?.kind === 'build'
}
export async function onDoneTool($: Dollar, e: any): Res {
  return (await lacksCommit($, e)) ? NEEDS_COMMIT : onDone($, e)
}

// A checkpoint is a line in the log: the status stays, the alpha is not woken. Only `taste` waits, for the user's eye.
export async function onCheckpoint($: Dollar, e: any): Res {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  let commit = String(e.commit ?? '')
  const p = isFullHash(commit) ? null : await readPack($, m.run, m.name)
  // A missing or short hash is the worktree HEAD (git's shortest is 4); `done` stays strict.
  if (p?.kind === 'build' && p.cwd) {
    const head = await worktreeHead($, p.cwd)
    if (head && (!commit || (commit.length >= 4 && head.startsWith(commit.toLowerCase())))) commit = head
  }
  if (await lacksCommit($, { ...e, commit })) return NEEDS_COMMIT
  if (commit && !isFullHash(commit)) return { deny: BAD_COMMIT }
  if (String(e.piece ?? '').trim().toLowerCase() === 'taste') return onTaste($, m, e)
  await logEvent($, m, `checkpoint: ${oneLine(String(e.piece ?? ''))}${commit ? ` (commit ${commit.slice(0, 12)})` : ''}`)
  return { result: 'Logged. Nobody answers a checkpoint: keep working. In doubt, use ask_alpha.' }
}

async function onTaste($: Dollar, m: Me, e: any): Res {
  const p = await readPack($, m.run, m.name)
  if (!p?.taste) return { deny: 'bloodhound: this pack has no taste stop; go on with your brief.' }
  if (p.taste === 'approved') return { deny: 'bloodhound: the look is approved already; go on with your brief.' }
  const gaps = await screenGaps($, { ...p, evidence: 'screens' }, e.screens)
  if (gaps.length) return { deny: `bloodhound: the user needs to see it: ${gaps.join('; ')}. Pass screens.` }
  const root = (await folder($, p)) ?? String(await $.session.cwd())
  const screens: string[] = e.screens.map((x: string) => absIn(root, x))
  await update($, m, () => ({ tasteScreens: screens, taste: 'asked', status: 'waiting', blocksInRow: 0, question: `taste: ${String(e.evidence ?? '')}` }))
  await logEvent($, m, `taste: ${oneLine(screens.join(', '))}`)
  await tell($, m, `[bloodhound] taste from ${m.name}: show the user this screen before the rest is built.\nScreens: ${screens.map(esc).join(', ')}\nEvidence: ${esc(e.evidence)}`)
  return { result: 'Sent. Stop here and change nothing; the verdict wakes you.' }
}

export async function onBaseline($: Dollar, e: any): Res {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  await update($, m, () => ({ baseline: { command: String(e.command ?? ''), summary: String(e.summary ?? ''), at: new Date().toISOString() } }))
  return { result: 'Baseline recorded. You may change files now.' }
}

const HANDOVER_FROM = ['working', 'pups', 'rejected']
// The asking prompt lands at the pack's next turn; by then the stop gate may have set these. Once asked, the handover stays allowed.
const HANDOVER_ASKED = ['stuck', 'waiting', 'paused']
export async function onHandover($: Dollar, e: any): Res {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  const p = await readPack($, m.run, m.name)
  if (!HANDOVER_FROM.includes(p?.status as string) && !(p?.notified?.handover && HANDOVER_ASKED.includes(p.status))) return { deny: 'bloodhound: handover only while working.' }
  // The old session lets go at once: no pack tools, no verdicts to it, and the fresh session can claim the pack.
  await update($, m, (x) => ({ status: 'handover', sessionId: null, oldSessions: [...(x.oldSessions ?? []), ...(x.sessionId ? [x.sessionId] : [])] }))
  await setRole($, { role: 'retired', run: null, name: null })
  finished = true
  await logEvent($, m, 'handed over')
  await tell($, m, `[bloodhound] ${m.name} handed over: start a fresh pack in ${esc(p?.cwd ?? '-')} with ${esc(e.path)}`)
  return { result: 'Handed over. Stop here; a fresh session continues from your handover file.' }
}

// Parallel Agent calls in one message run their hooks at once. They are not queued: waiting in a queue counts against
// each hook's time budget, and the hooks that ran out were dropped uncounted (sniff run, "ignored its signal").
// Spawns between the cap check and their start are reserved here instead, so the cap holds; the count is a locked update.
let starting = 0
// Spawns that finished starting: one that finished while our agent.list was in flight may be missing from that list.
let started = 0
// The spawn answer names the model the pup runs on; the pack keeps the distinct ones for its cost line.
export async function onSpawn($: Dollar, e: any, next: any) {
  // Only a pack is capped; an error here lets the pup start (register's .catch), a broken counter must not block work.
  const pm = await me($)
  let r: any
  if (pm) {
    const max = limitsFor(await readRun($, pm.run)).maxPups
    const before = started
    const listed = (await $.agent.list().catch(() => [])).filter((a: any) => ['pending', 'running', 'waiting'].includes(a.status)).length
    // No await between this check and the reservation. Counting a fresh start twice only errs toward refusing.
    const n = listed + starting + (started - before)
    if (n >= max) return { deny: `bloodhound: maxPups ${max} reached (${n} running). Wait until one finishes, then start the next.` }
    starting++
    // A spawn that fails is answered here: the outer .catch would call next a second time, uncapped and uncounted.
    try { r = await next(e) } catch (err) { return { deny: `bloodhound: the pup did not start (${String((err as any)?.message ?? err).slice(0, 200)}).` } }
    finally { starting--; if (r) started++ }
  } else r = await next(e)
  const m = r ? pm : null
  // The live agent list drops finished agents, so the spawns are counted here.
  // A failing counter must not make the caller run next twice.
  if (m) try { await update($, m, (p) => ({ cost: { usd: null, running: 0, ...p.cost, pups: (p.cost?.pups ?? 0) + 1, models: [...new Set([...(p.cost?.models ?? []), ...(r.model ? [r.model as string] : [])])] } })) } catch {}
  return r
}

// Research packs are never gated; a build pack may not change files before it recorded the test baseline; a check pack writes only its report folder and may not commit.
export async function onGate($: Dollar, e: any, next: any) {
  const isWrite = ['Edit', 'Write', 'NotebookEdit'].includes(e.tool)
  const m = isWrite || ['Bash', 'PowerShell', 'Monitor'].includes(e.tool) ? await me($) : null
  const p = m && (await readPack($, m.run, m.name))
  // A pack session without a readable pack file has no gate and no status: writes fail closed.
  if (isWrite && m && !p) return { deny: 'bloodhound: your pack file is missing; ask the alpha.' }
  if (p?.kind === 'check') {
    if (!isWrite) return NEW_COMMIT.test(String(e.command ?? '')) ? { deny: 'bloodhound: a check pack does not commit' } : next(e)
    const flat = (t: string) => t.split(String.fromCharCode(92)).join('/')
    const cwd = flat(String(p.cwd ?? '')), report = flat(String(p.report ?? ''))
    // UNC and drive-relative paths are never ours; a rooted path without a drive lands on the cwd's drive.
    const raw = e.tool === 'NotebookEdit' ? e.notebook_path : e.file_path
    const n = typeof raw === 'string' ? flat(raw) : ''
    const abs = !n || n.startsWith('//') || /^[A-Za-z]:(?!\/)/.test(n) ? null : /^[A-Za-z]:\//.test(n) ? n : n.startsWith('/') ? (/^[A-Za-z]:/.exec(cwd)?.[0] ?? '') + n : `${cwd}/${n}`
    // The report must sit in a folder of its own, inside the project: the project root is never open.
    const folder = report.includes('/') ? `${cwd}/${report.replace(/\/[^/]*$/, '')}` : ''
    const handover = `${await runDir($, m!.run)}/pack/${m!.name}-handover.md`
    const ok = abs && cwd && folder && !n.split('/').includes('..') && insideDir(abs, folder) && insideDir(folder, cwd) && goodBelow(abs, cwd)
    return ok || (abs && flat(abs) === handover)
      ? next(e) : { deny: 'bloodhound: a check pack only writes its report folder' }
  }
  if (isWrite && p?.taste === 'asked' && String(e.file_path ?? '').split(String.fromCharCode(92)).join('/') !== `${await runDir($, m!.run)}/pack/${m!.name}-handover.md`) return { deny: 'bloodhound: the user is looking at your screen; change nothing until the verdict.' }
  return isWrite && p && p.kind === 'build' && !p.baseline ? { deny: 'bloodhound: record the test baseline first with the baseline tool.' } : next(e)
}

// Only the user's own input is forwarded; the alpha and plugins never are (no echo loop).
const FROM_ALPHA = ['peer', 'peer-send-message']
const FROM_USER = ['composer', 'bridge']

// The brief a pack is started with arrives as the session's first typed prompt; the alpha wrote it, so it is not forwarded back.
// shortcut: whatever its length, the first prompt after adoption is the brief; only `stop` is always the user's.
let briefPending = false
let firstPrompt = true // reset at session start (adoptWorktree)

export async function onSubmit($: Dollar, e: any, next: any) {
  let m = await me($)
  const kind = e.origin?.kind
  const first = kind === 'composer' && firstPrompt
  if (kind === 'composer') firstPrompt = false
  // Only a session without a role, at its first prompt, takes a brief marker: the alpha never adopts one.
  if (!m && first && (await getRole($)).role === 'none') {
    m = await adoptBrief($, String(e.text))
    if (m) return next(e) // the alpha wrote this brief: not forwarded
  }
  if (m && FROM_ALPHA.includes(kind)) {
    // A peer message arrives wrapped in <cross-session-message from="..." ...>...</cross-session-message>.
    const raw = String(e.text)
    const from = /<cross-session-message[^>]*\sfrom="([^"]*)"/.exec(raw)?.[1]
    const sn = (await readAlpha($, m.run))?.sessionName
    // shortcut: the origin carries no sender id; `from` may be a session name rather than an id, so only a
    // `from` that is an id (hex/dashes) and differs from the alpha's id is refused. Upgrade once `from` is verified live.
    const isId = !!from && /^[0-9a-f-]{8,}$/i.test(from)
    if (isId && sn && from !== sn && !sn.startsWith(from!)) return next(e) // another session: never a verdict
    // Only a verdict file newer than the pack's last progress sets the status; message text never does.
    const v = await readVerdict($, m.run, m.name)
    await update($, m, (p) => {
      const fresh = !!v && Date.parse(v.at) > Date.parse(p.lastProgressAt)
      // rejections and the pinned commit are repaired from the verdict file too, in case a stale pack write lost them.
      const set: Partial<PackFile> = fresh ? { lastFromAlpha: v.notes, ...(v.piece ? (v.piece === 'taste' && p.taste === 'asked' ? { taste: v.approved ? 'approved' as const : 'open' as const, status: 'working' as const, question: null } : {}) : { status: v.approved ? 'approved' : 'rejected', rejections: Math.max(p.rejections, v.rejections ?? 0), ...(v.approved ? { pinned: v.commit ?? p.pinned } : {}) }) }
        : ['waiting', 'paused', 'stuck'].includes(p.status) && p.taste !== 'asked' ? { status: 'working' } : {}
      // Any word from the alpha restarts the block counts.
      return { ...set, blocksInRow: 0, totalBlocks: 0, progressSinceBlock: false, lastProgressAt: new Date().toISOString() }
    })
  } else if (m && FROM_USER.includes(kind)) {
    const text = String(e.text)
    const stop = text.trim().toLowerCase() === 'stop'
    const brief = briefPending && !stop
    briefPending = false
    if (!brief) {
      await tell($, m, `[bloodhound] the user told ${m.name}:\n${esc(text)}`)
      // `stop` releases the gate until the user types anything else.
      if (stop || (await readPack($, m.run, m.name))?.userStop) await update($, m, () => ({ userStop: stop }))
    }
  }
  return next(e)
}

// Finished: handed over, or approved while this session looked on. A reopened approved pack (`claude attach`) starts with
// `open` false and stays.
let finished = false
let open = false
export async function tick($: Dollar): Promise<void> {
  const m = await me($)
  if (!m) return finished ? void (await close($)) : undefined
  finished = false // a pack again
  const p0 = await readPack($, m.run, m.name)
  if (p0?.status === 'approved' && open) return void (await close($))
  open = !!p0 && p0.status !== 'approved'
  const l = limitsFor(await readRun($, m.run))
  const u = await $.session.usage()
  const rate = (k: string) => (u.rateLimits as any[]).find((r) => r.kind === k)?.percentUsed ?? null
  const alpha = await readAlpha($, m.run)
  const dead = !alphaAlive(alpha?.heartbeat ?? null, await $.clock.now(), l)
  const five = rate('five_hour'), week = rate('seven_day')
  const pause = dead && usageAction(five, week, l) === 'pause'
  const now: number = await $.clock.now()
  const sid = await $.session.id()
  const agents: any[] = await $.agent.list().catch(() => [])
  const running = agents.filter((a) => a.status === 'pending' || a.status === 'running' || a.status === 'waiting').length
  const pct: number | null = u.context?.percent ?? null
  let handover = false
  // The usage reading goes to the alpha too: its own numbers go stale while it idles.
  await update($, m, (p) => {
    // Decided on the file as it is now: the pack may have signed off since the tick began.
    handover = pct !== null && pct >= l.packHandoverAt && !p.notified?.handover && HANDOVER_FROM.includes(p.status)
    return {
    contextPct: pct,
    // `at` moves only when the numbers do: the reading is the last response's and may be hours old.
    usage: p.usage && p.usage.fiveHour === five && p.usage.week === week ? p.usage : { fiveHour: five, week, at: new Date(now).toISOString() },
    // AgentInfo has no model field: onSpawn records the models and the spawn count, the tick keeps them.
    // A new session already claimed this pack (handover race): leave its cost alone, or the old usd is counted twice.
    ...(p.sessionId && p.sessionId !== sid ? {} : { cost: { ...rollCost(p.cost, u.cost?.usd ?? null, sid), pups: p.cost?.pups ?? 0, running, models: p.cost?.models ?? [] } }),
    ...(handover ? { notified: { ...p.notified, handover: true } } : {}),
    ...(pause && ['working', 'rejected', 'pups'].includes(p.status) ? { status: 'paused' as const }
      : running > 0 && ['working', 'stuck'].includes(p.status) ? { status: 'pups' as const }
      : running === 0 && p.status === 'pups' ? { status: 'working' as const } : {}),
    }
  })
  if (handover) await $.prompt.submit({ text: `[bloodhound] Your context is filling up. Now, before anything else, write a handover to ${await runDir($, m.run)}/pack/${m.name}-handover.md (state, what is done, what is next), then call the handover tool with that path. If you already signed off, ignore this.` }).catch(() => {})
}

// `claude --bg` does not pass the caller's environment to the session, so a build pack the alpha started is
// recognised by its worktree folder `.claude/worktrees/bh-<name>` -- but only when the alpha registered that pack
// (add_pack) in the current run and nobody else owns it: a stale folder or a second window never becomes a pack.
const WORKTREE = /[\\/]\.claude[\\/]worktrees[\\/]bh-([A-Za-z0-9_-]{1,40})[\\/]?$/
export async function adoptWorktree($: Dollar): Promise<void> {
  firstPrompt = true
  briefPending = false
  refused = null
  if ((await getRole($)).role !== 'none') return
  const name = WORKTREE.exec(String(await $.session.cwd()))?.[1]
  const run = name ? await currentRun($) : null
  if (!name || !run) return
  const p = await readPack($, run, name)
  if (p?.kind !== 'build' || (await refuse($, run, p))) return
  await claim($, run, p)
  briefPending = true // a re-brief in a fresh session has no handover either: the first prompt is the brief, whoever typed it
}

// A session that claimed the pack and was stopped right after (started in the wrong folder) still looks alive for
// aliveMs: `claude agents` tells whether it runs. When the CLI cannot tell, a fresh claim holds, as before.
export async function heldBy($: Dollar, p: PackFile, run: string): Promise<string | null> {
  if (!(await liveOwner($, p, run))) return null
  const live = await liveSessions($)
  return live && !live.has(p.sessionId!) ? null : p.sessionId
}
// Refused sessions hear it in their rules (compose) and the alpha hears it at once: an unadopted session works without gates.
let refused: { name: string; owner: string } | null = null
async function refuse($: Dollar, run: string, p: PackFile): Promise<boolean> {
  const owner = await heldBy($, p, run)
  refused = owner ? { name: p.name, owner } : null
  if (owner) await tell($, { run, name: p.name }, `[bloodhound] session ${await $.session.id()} started in ${p.name}'s folder, but session ${owner} holds pack ${p.name}. The new session is no pack (no gates, no sign-off). Stop the one that should not run (claude stop <first 8 characters of its id>), then start the pack again.`)
  return !!owner
}

// A research pack has no worktree: its brief starts with `bloodhound pack <name> run <run-id>`.
const MARKER = /^bloodhound pack ([A-Za-z0-9_-]{1,40}) run ([A-Za-z0-9_-]{1,40})[ \t\r]*(?:\n|$)/
async function adoptBrief($: Dollar, text: string): Promise<Me | null> {
  const [, name, run] = MARKER.exec(text) ?? []
  if (!name || !run || run !== (await currentRun($))) return null
  const p = await readPack($, run, name)
  if ((p?.kind !== 'research' && p?.kind !== 'check') || (await refuse($, run, p))) return null
  await claim($, run, p)
  await packActivate($)
  await openPanes($)
  return { run, name }
}

let packTimer: { cancel: () => void } | null = null
async function close($: Dollar): Promise<void> {
  finished = open = false
  packTimer?.cancel()
  packTimer = null
  await leave($)
}
// A tick that takes longer than 30 s (a slow machine) is not started twice.
let ticking = false
function guardedTick($: Dollar): void {
  if (ticking) return
  ticking = true
  void tick($).catch(() => {}).finally(() => { ticking = false })
}
// Tools, own session id and tick for a pack session: at session start, or right after bloodhound-join.
export async function packActivate($: Dollar): Promise<void> {
  const m = await me($)
  if (!m) return
  await $.tool.register({ name: 'ask_alpha', description: 'Ask the alpha session a question, then stop and wait for the answer.', inputSchema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] }, isDeferred: false })
  await $.tool.register({ name: 'done', description: 'Sign off your work for review by the alpha. A build pack passes the commit it signs off.', inputSchema: { type: 'object', properties: { summary: { type: 'string' }, evidence: { type: 'string' }, commit: { type: 'string' }, screens: { type: 'array', items: { type: 'string' }, description: 'Screenshot paths, when the pack needs them as evidence.' }, noChange: { type: 'string', description: 'Only when no file had to change: the reason.' }, tests: { type: 'object', description: 'Your own test run of the verify command, when the pack has one.', properties: { command: { type: 'string' }, commit: { type: 'string' }, passed: { type: 'boolean' }, summary: { type: 'string' } }, required: ['command', 'commit', 'passed', 'summary'] } }, required: ['summary', 'evidence'] }, isDeferred: false })
  await $.tool.register({ name: 'checkpoint', description: 'Log a finished piece of the brief, then keep working; nobody answers. With piece "taste" (only for a pack with a taste stop) the user judges the screens first.', inputSchema: { type: 'object', properties: { piece: { type: 'string' }, commit: { type: 'string' }, evidence: { type: 'string' }, screens: { type: 'array', items: { type: 'string' }, description: 'Screenshot paths, for piece "taste".' } }, required: ['piece', 'evidence'] }, isDeferred: false })
  await $.tool.register({ name: 'baseline', description: 'Record the test baseline of a build pack before you change any file: the command you ran and a one-line summary of the result.', inputSchema: { type: 'object', properties: { command: { type: 'string' }, summary: { type: 'string' } }, required: ['command', 'summary'] }, isDeferred: false })
  await $.tool.register({ name: 'handover', description: 'After you wrote the handover file the alpha asked for: pass its path. A fresh session takes over.', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }, isDeferred: false })
  const sessionId: string = await $.session.id()
  // A pack the alpha started has no pack file yet; without one there is no gate and no status.
  if (await readPack($, m.run, m.name)) await update($, m, (p) => ({ sessionId, ...(['planned', 'handover'].includes(p.status) ? { status: 'working' as const, notified: { ...p.notified, handover: false }, lastProgressAt: new Date().toISOString() } : {}) }))
  else await writePack($, m.run, { ...newPack(m.name), sessionId })
  packTimer?.cancel()
  packTimer = $.clock.every(30_000, () => guardedTick($))
}


export function registerPack(on: On): void {
  on('prompt.compose', ($, e, next) => compose($, e, next))
  on('classic.Stop', ($, e, next) => onStop($, e, next))
  on('tool.call', { tool: ASK }, ($, e) => onAsk($, e)).catch(() => ({ deny: 'bloodhound: ask_alpha failed.' }))
  on('tool.call', { tool: DONE }, ($, e) => onDoneTool($, e)).catch(() => ({ deny: 'bloodhound: done failed.' }))
  on('tool.call', { tool: CHECKPOINT }, ($, e) => onCheckpoint($, e)).catch(() => ({ deny: 'bloodhound: checkpoint failed.' }))
  on('tool.call', { tool: BASELINE }, ($, e) => onBaseline($, e)).catch(() => ({ deny: 'bloodhound: baseline failed.' }))
  on('tool.call', { tool: HANDOVER }, ($, e) => onHandover($, e)).catch(() => ({ deny: 'bloodhound: handover failed.' }))
  // One matcher-less hook only: the gate first, then progress.
  on('tool.call', ($, e, next) => onGate($, e, (x: any) => onProgress($, x, next))).catch(($, e, next) => next(e))
  on('prompt.submit', ($, e, next) => onSubmit($, e, next))
  on('agent.spawn', ($, e, next) => onSpawn($, e, next)).catch(($, e, next) => next(e))
}
