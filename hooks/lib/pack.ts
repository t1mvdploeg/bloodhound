import type { Register } from 'claude-code'
import type { PackFile } from './types'
import { alphaAlive, isProgress, stopDecision, usageAction } from './rules'
import { currentRun, limitsFor, newPack, readAlpha, readPack, readRun, readVerdict, runDir, writePack } from './runs'
import { getRole, setRole } from './role'
import { PACK_RULES, PAUSE_LINE, RESEARCH_RULES } from './prompts'
import { sourceGaps, sourcesPath } from './research'
import { openPanes } from './panes'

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
  // A handover gives the pack file to a fresh session: the old one is no pack any more.
  const sid = (await readPack($, r.run, r.name))?.sessionId
  if (sid && sid !== (await $.session.id())) { await setRole($, { role: 'none', run: null, name: null }); return null }
  return { run: r.run, name: r.name }
}

// The own session id goes into the pack file before the role is set, or me() would drop this session.
export async function claim($: Dollar, run: string, p: PackFile): Promise<void> {
  await writePack($, run, { ...p, sessionId: await $.session.id(), updatedAt: new Date().toISOString() })
  await setRole($, { role: 'pack', run, name: p.name })
}

async function update($: Dollar, m: Me, patch: (p: PackFile) => Partial<PackFile>): Promise<void> {
  const p = await readPack($, m.run, m.name)
  if (p) await writePack($, m.run, { ...p, ...patch(p), updatedAt: new Date().toISOString() })
}

// Pack or user text must never carry the mod's prefix: normalise line breaks and defuse every occurrence.
const BREAKS = ['\r\n', '\r', ' ', ' ', '\u0085']
export const esc = (t: string): string => BREAKS.reduce((s, b) => s.split(b).join('\n'), String(t)).replace(/\[bloodhound\]/gi, '(bloodhound)')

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

export async function compose($: Dollar, e: any, next: any) {
  const r = await next(e)
  const m = await me($)
  if (!m) return r
  const p = await readPack($, m.run, m.name)
  const paused = p?.status === 'paused' || !!(await readAlpha($, m.run))?.paused
  // The verdict notes reach the pack here: the wake message only says approved or rejected.
  const verdict = p?.lastFromAlpha ? `\nLast verdict from the alpha: ${esc(p.lastFromAlpha)}\n(run ${m.run}, verdict file ${await runDir($, m.run)}/verdicts/${m.name}.json)` : ''
  const text = (p?.kind === 'research' ? RESEARCH_RULES : PACK_RULES) + verdict + (paused ? `\n${PAUSE_LINE}` : '')
  return { ...r, sections: [...r.sections, { id: 'bloodhound:pack-rules', text, scope: 'session' }] }
}

export async function onStop($: Dollar, e: any, next: any) {
  const m = await me($)
  if (!m) return next(e)
  const p = await readPack($, m.run, m.name)
  if (!p) return next(e)
  // Pups run in this session: a pack waiting for them is working, so no block and no block count.
  if ((await $.agent.list().catch(() => [])).some((a: any) => ['pending', 'running', 'waiting'].includes(a.status))) return next(e)
  const alpha = await readAlpha($, m.run)
  // A run that ended (or was replaced) releases the pack, whatever the old heartbeat says.
  const ended = (await currentRun($)) !== m.run
  const l = limitsFor(await readRun($, m.run))
  const d = stopDecision(p, { alphaAlive: !ended && alphaAlive(alpha?.heartbeat ?? null, await $.clock.now(), l), paused: p.status === 'paused' || !!alpha?.paused }, l)
  if (d.kind === 'block') {
    await update($, m, (x) => ({ blocksInRow: x.blocksInRow + 1, totalBlocks: (x.totalBlocks ?? 0) + 1, progressSinceBlock: false }))
    return { ...(await next(e)), block: d.reason }
  }
  if (d.markStuck && p.status !== 'stuck') { // once per stuck episode
    await update($, m, () => ({ status: 'stuck' }))
    await tell($, m, `[bloodhound] ${m.name} is stuck: blocked ${l.maxBlocks} times without progress.`)
  }
  return next(e)
}

export async function onProgress($: Dollar, e: any, next: any) {
  const r = await next(e)
  const m = isProgress(e.tool) ? await me($) : null
  if (!m) return r
  // A commit that failed or had nothing to commit signs nothing off again.
  const committed = e.tool === 'Bash' && String(e.command ?? '').includes('git commit') && !r?.isError && !String(r?.text ?? '').includes('nothing to commit')
  const reopen = committed && (await readPack($, m.run, m.name))?.status === 'approved'
  await update($, m, () => ({ progressSinceBlock: true, blocksInRow: 0, lastStep: e.tool, lastProgressAt: new Date().toISOString(), ...(reopen ? { status: 'working' as const } : {}) }))
  if (reopen) await tell($, m, `[bloodhound] ${m.name} committed after approval: a new sign-off is needed`)
  return r
}

export async function onAsk($: Dollar, e: any) {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  const question = String(e.question ?? '')
  await update($, m, () => ({ status: 'waiting', question }))
  await tell($, m, `[bloodhound] question from ${m.name}: ${esc(question)}`)
  return { result: 'Sent to the alpha. Stop here; the answer will wake you.' }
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

export async function onDone($: Dollar, e: any) {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  const p = await readPack($, m.run, m.name)
  if (p?.status === 'review') return { result: 'Already waiting for review.' }
  const gaps = p?.kind === 'research' ? await researchGaps($, p) : []
  if (gaps.length) {
    const lines = [...gaps.slice(0, 20), ...(gaps.length > 20 ? [`and ${gaps.length - 20} more`] : [])]
    return { deny: `bloodhound: not done, gaps:\n${lines.map((g) => `- ${g}`).join('\n')}` }
  }
  await update($, m, () => ({ status: 'review', blocksInRow: 0, question: null }))
  const commit = e.commit ? `\nCommit: ${esc(e.commit)}` : ''
  const base = p?.baseline ? `\nBaseline: ${esc(p.baseline.command)} → ${esc(p.baseline.summary)}` : ''
  await tell($, m, `[bloodhound] ${m.name} signed off for review.\nSummary: ${esc(e.summary)}\nEvidence: ${esc(e.evidence)}${commit}${base}`)
  return { result: 'Signed off. Stop here; the alpha will review.' }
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

// A checkpoint is a mid-work review: the status stays, so the gate stays closed.
export async function onCheckpoint($: Dollar, e: any): Res {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  if (await lacksCommit($, e)) return NEEDS_COMMIT
  await tell($, m, `[bloodhound] checkpoint from ${m.name}: ${esc(e.piece)}\nCommit: ${esc(e.commit ?? '-')}\nEvidence: ${esc(e.evidence)}`)
  return { result: 'Checkpoint sent. Keep working; the alpha answers with a short verdict.' }
}

export async function onBaseline($: Dollar, e: any): Res {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  await update($, m, () => ({ baseline: { command: String(e.command ?? ''), summary: String(e.summary ?? ''), at: new Date().toISOString() } }))
  return { result: 'Baseline recorded. You may change files now.' }
}

const HANDOVER_FROM = ['working', 'pups', 'rejected']
export async function onHandover($: Dollar, e: any): Res {
  const m = await me($)
  if (!m) return { deny: 'bloodhound: not a pack session.' }
  const p = await readPack($, m.run, m.name)
  if (!HANDOVER_FROM.includes(p?.status as string)) return { deny: 'bloodhound: handover only while working.' }
  await update($, m, () => ({ status: 'handover' }))
  await tell($, m, `[bloodhound] ${m.name} handed over: start a fresh pack in ${esc(p?.cwd ?? '-')} with ${esc(e.path)}`)
  return { result: 'Handed over. Stop here; a fresh session continues from your handover file.' }
}

// The spawn answer names the model the pup runs on; the pack keeps the distinct ones for its cost line.
export async function onSpawn($: Dollar, e: any, next: any) {
  const r = await next(e)
  const m = r ? await me($) : null
  // The live agent list drops finished agents, so the spawns are counted here.
  if (m) await update($, m, (p) => ({ cost: { usd: null, running: 0, ...p.cost, pups: (p.cost?.pups ?? 0) + 1, models: [...new Set([...(p.cost?.models ?? []), ...(r.model ? [r.model as string] : [])])] } }))
  return r
}

// Research packs are never gated; a build pack may not change files before it recorded the test baseline.
export async function onGate($: Dollar, e: any, next: any) {
  const m = ['Edit', 'Write', 'NotebookEdit'].includes(e.tool) ? await me($) : null
  const p = m && (await readPack($, m.run, m.name))
  return p && p.kind === 'build' && !p.baseline ? { deny: 'bloodhound: record the test baseline first with the baseline tool.' } : next(e)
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
      const set: Partial<PackFile> = fresh ? { lastFromAlpha: v.notes, ...(v.piece ? {} : { status: v.approved ? 'approved' : 'rejected' }) }
        : ['waiting', 'paused', 'stuck'].includes(p.status) ? { status: 'working' } : {}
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
      if (stop) await update($, m, () => ({ userStop: true }))
    }
  }
  return next(e)
}

export async function tick($: Dollar): Promise<void> {
  const m = await me($)
  if (!m) return
  const p0 = await readPack($, m.run, m.name)
  const l = limitsFor(await readRun($, m.run))
  const u = await $.session.usage()
  const rate = (k: string) => (u.rateLimits as any[]).find((r) => r.kind === k)?.percentUsed ?? null
  const alpha = await readAlpha($, m.run)
  const dead = !alphaAlive(alpha?.heartbeat ?? null, await $.clock.now(), l)
  const five = rate('five_hour'), week = rate('seven_day')
  const pause = dead && usageAction(five, week, l) === 'pause'
  const agents: any[] = await $.agent.list().catch(() => [])
  const running = agents.filter((a) => a.status === 'pending' || a.status === 'running').length
  const pct: number | null = u.context?.percent ?? null
  const handover = pct !== null && pct >= l.packHandoverAt && !p0?.notified?.handover && HANDOVER_FROM.includes(p0?.status as string)
  // The usage reading goes to the alpha too: its own numbers go stale while it idles.
  await update($, m, (p) => ({
    contextPct: pct,
    usage: { fiveHour: five, week, at: new Date().toISOString() },
    // AgentInfo has no model field: onSpawn records the models and the spawn count, the tick keeps them.
    cost: { usd: u.cost?.usd ?? null, pups: p.cost?.pups ?? 0, running, models: p.cost?.models ?? [] },
    ...(handover ? { notified: { ...p.notified, handover: true } } : {}),
    ...(pause && ['working', 'rejected', 'pups'].includes(p.status) ? { status: 'paused' as const }
      : running > 0 && ['working', 'stuck'].includes(p.status) ? { status: 'pups' as const }
      : running === 0 && p.status === 'pups' ? { status: 'working' as const } : {}),
  }))
  if (handover) await $.prompt.submit({ text: `[bloodhound] Your context is filling up. Write a handover to ${await runDir($, m.run)}/pack/${m.name}-handover.md (state, what is done, what is next), then call the handover tool with that path.` }).catch(() => {})
}

// `claude --bg` does not pass the caller's environment to the session, so a build pack the alpha started is
// recognised by its worktree folder `.claude/worktrees/bh-<name>` -- but only when the alpha registered that pack
// (add_pack) in the current run and nobody else owns it: a stale folder or a second window never becomes a pack.
const WORKTREE = /[\\/]\.claude[\\/]worktrees[\\/]bh-([A-Za-z0-9_-]{1,40})[\\/]?$/
export async function adoptWorktree($: Dollar): Promise<void> {
  firstPrompt = true
  if ((await getRole($)).role !== 'none') return
  const name = WORKTREE.exec(String(await $.session.cwd()))?.[1]
  const run = name ? await currentRun($) : null
  if (!name || !run) return
  const p = await readPack($, run, name)
  if (p?.kind !== 'build' || (await liveOwner($, p, run))) return
  await claim($, run, p)
  briefPending = !p.sessionId || p.status === 'handover'
}

// A research pack has no worktree: its brief starts with `bloodhound pack <name> run <run-id>`.
const MARKER = /^bloodhound pack ([A-Za-z0-9_-]{1,40}) run ([A-Za-z0-9_-]{1,40})[ \t\r]*(?:\n|$)/
async function adoptBrief($: Dollar, text: string): Promise<Me | null> {
  const [, name, run] = MARKER.exec(text) ?? []
  if (!name || !run || run !== (await currentRun($))) return null
  const p = await readPack($, run, name)
  if (p?.kind !== 'research' || (await liveOwner($, p, run))) return null
  await claim($, run, p)
  await packActivate($)
  await openPanes($)
  return { run, name }
}

let packTimer: { cancel: () => void } | null = null
// Tools, own session id and tick for a pack session: at session start, or right after bloodhound-join.
export async function packActivate($: Dollar): Promise<void> {
  const m = await me($)
  if (!m) return
  await $.tool.register({ name: 'ask_alpha', description: 'Ask the alpha session a question, then stop and wait for the answer.', inputSchema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] }, isDeferred: false })
  await $.tool.register({ name: 'done', description: 'Sign off your work for review by the alpha. A build pack passes the commit it signs off.', inputSchema: { type: 'object', properties: { summary: { type: 'string' }, evidence: { type: 'string' }, commit: { type: 'string' } }, required: ['summary', 'evidence'] }, isDeferred: false })
  await $.tool.register({ name: 'checkpoint', description: 'Report a finished piece of the brief for a short check by the alpha, then keep working.', inputSchema: { type: 'object', properties: { piece: { type: 'string' }, commit: { type: 'string' }, evidence: { type: 'string' } }, required: ['piece', 'evidence'] }, isDeferred: false })
  await $.tool.register({ name: 'baseline', description: 'Record the test baseline of a build pack before you change any file: the command you ran and a one-line summary of the result.', inputSchema: { type: 'object', properties: { command: { type: 'string' }, summary: { type: 'string' } }, required: ['command', 'summary'] }, isDeferred: false })
  await $.tool.register({ name: 'handover', description: 'After you wrote the handover file the alpha asked for: pass its path. A fresh session takes over.', inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }, isDeferred: false })
  const sessionId: string = await $.session.id()
  // A pack the alpha started has no pack file yet; without one there is no gate and no status.
  if (await readPack($, m.run, m.name)) await update($, m, (p) => ({ sessionId, ...(['planned', 'handover'].includes(p.status) ? { status: 'working' as const, notified: { ...p.notified, handover: false } } : {}) }))
  else await writePack($, m.run, { ...newPack(m.name), sessionId })
  packTimer?.cancel()
  packTimer = $.clock.every(30_000, () => { void tick($).catch(() => {}) })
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
