import type { Register } from 'claude-code'
import { LIMITS } from './types'
import type { PackFile } from './types'
import { alphaAlive, isProgress, stopDecision, usageAction } from './rules'
import { currentRun, newPack, readAlpha, readPack, writePack } from './runs'
import { getRole, setRole } from './role'
import { PACK_RULES, PAUSE_LINE } from './prompts'

type On = Parameters<Register>[0]
// Loose on purpose (like runs.ts): the functions are tested with an in-memory `$`.
type Dollar = any
type Me = { run: string; name: string }

export const ASK = 'mcp__watchdog__ask_alpha'
export const DONE = 'mcp__watchdog__done'

// null unless this session is a pack session of a run.
export async function me($: Dollar): Promise<Me | null> {
  const r = await getRole($)
  return r.role === 'pack' && r.run && r.name ? { run: r.run, name: r.name } : null
}

async function update($: Dollar, m: Me, patch: (p: PackFile) => Partial<PackFile>): Promise<void> {
  const p = await readPack($, m.run, m.name)
  if (p) await writePack($, m.run, { ...p, ...patch(p), updatedAt: new Date().toISOString() })
}

// Pack or user text must never carry the mod's prefix: normalise line breaks and defuse every occurrence.
const BREAKS = ['\r\n', '\r', ' ', ' ', '\u0085']
export const esc = (t: string): string => BREAKS.reduce((s, b) => s.split(b).join('\n'), String(t)).replace(/\[watchdog\]/gi, '(watchdog)')

// A pack file is owned while another session wrote to it within the alive window (the pack tick refreshes it every 30 s).
export async function liveOwner($: Dollar, p: PackFile | null): Promise<boolean> {
  if (!p?.sessionId || !(Date.now() - Date.parse(p.updatedAt) < LIMITS.aliveMs)) return false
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
  const text = paused ? `${PACK_RULES}\n${PAUSE_LINE}` : PACK_RULES
  return { ...r, sections: [...r.sections, { id: 'watchdog:pack-rules', text, scope: 'session' }] }
}

export async function onStop($: Dollar, e: any, next: any) {
  const m = await me($)
  if (!m) return next(e)
  const p = await readPack($, m.run, m.name)
  if (!p) return next(e)
  const alpha = await readAlpha($, m.run)
  // A run that ended (or was replaced) releases the pack, whatever the old heartbeat says.
  const ended = (await currentRun($)) !== m.run
  const d = stopDecision(p, { alphaAlive: !ended && alphaAlive(alpha?.heartbeat ?? null, await $.clock.now()), paused: p.status === 'paused' || !!alpha?.paused })
  if (d.kind === 'block') {
    await update($, m, (x) => ({ blocksInRow: x.blocksInRow + 1, totalBlocks: (x.totalBlocks ?? 0) + 1, progressSinceBlock: false }))
    return { ...(await next(e)), block: d.reason }
  }
  if (d.markStuck && p.status !== 'stuck') { // once per stuck episode
    await update($, m, () => ({ status: 'stuck' }))
    await tell($, m, `[watchdog] ${m.name} is stuck: blocked ${LIMITS.maxBlocks} times without progress.`)
  }
  return next(e)
}

export async function onProgress($: Dollar, e: any, next: any) {
  const r = await next(e)
  const m = isProgress(e.tool) ? await me($) : null
  if (m) await update($, m, () => ({ progressSinceBlock: true, blocksInRow: 0, lastStep: e.tool }))
  return r
}

export async function onAsk($: Dollar, e: any) {
  const m = await me($)
  if (!m) return { deny: 'watchdog: not a pack session.' }
  const question = String(e.question ?? '')
  await update($, m, () => ({ status: 'waiting', question }))
  await tell($, m, `[watchdog] question from ${m.name}: ${esc(question)}`)
  return { result: 'Sent to the alpha. Stop here; the answer will wake you.' }
}

export async function onDone($: Dollar, e: any) {
  const m = await me($)
  if (!m) return { deny: 'watchdog: not a pack session.' }
  const p = await readPack($, m.run, m.name)
  if (p?.status === 'review') return { result: 'Already waiting for review.' }
  await update($, m, () => ({ status: 'review', blocksInRow: 0, question: null }))
  await tell($, m, `[watchdog] ${m.name} signed off for review.\nSummary: ${esc(e.summary)}\nEvidence: ${esc(e.evidence)}`)
  return { result: 'Signed off. Stop here; the alpha will review.' }
}

// Only the user's own input is forwarded; the alpha and plugins never are (no echo loop).
const FROM_ALPHA = ['peer', 'peer-send-message']
const FROM_USER = ['composer', 'bridge']

// The brief a pack is started with arrives as the session's first typed prompt; the alpha wrote it, so it is not forwarded back.
// shortcut: the brief is recognised as the first long (200+ characters) message; short input, `stop` included, is always the user's.
let briefPending = false
const BRIEF_MIN = 200

export async function onSubmit($: Dollar, e: any, next: any) {
  const m = await me($)
  const kind = e.origin?.kind
  if (m && FROM_ALPHA.includes(kind)) {
    // A peer message arrives wrapped in <cross-session-message from="..." ...>...</cross-session-message>.
    const raw = String(e.text)
    const from = /<cross-session-message[^>]*\sfrom="([^"]*)"/.exec(raw)?.[1]
    const sn = (await readAlpha($, m.run))?.sessionName
    // shortcut: the origin carries no sender id; `from` may be a session name rather than an id, so only a
    // `from` that is an id (hex/dashes) and differs from the alpha's id is refused. Upgrade once `from` is verified live.
    const isId = !!from && /^[0-9a-f-]{8,}$/i.test(from)
    if (isId && sn && from !== sn && !sn.startsWith(from!)) return next(e) // another session: never a verdict
    const t = raw.replace(/<\/?cross-session-message[^>]*>/g, '').trim()
    const verdict = /^\[watchdog\] (approved|rejected)/m.exec(t)?.[1]
    const status = verdict === 'rejected' ? 'rejected' : verdict === 'approved' ? 'approved' : 'working'
    // Any word from the alpha restarts the block counts.
    await update($, m, () => ({ status, lastFromAlpha: t, blocksInRow: 0, totalBlocks: 0, progressSinceBlock: false }))
  } else if (m && FROM_USER.includes(kind)) {
    const text = String(e.text)
    const stop = text.trim().toLowerCase() === 'stop'
    const brief = briefPending && !stop && text.length >= BRIEF_MIN
    briefPending = false
    if (!brief) {
      await tell($, m, `[watchdog] the user told ${m.name}:\n${esc(text)}`)
      if (stop) await update($, m, () => ({ userStop: true }))
    }
  }
  return next(e)
}

export async function tick($: Dollar): Promise<void> {
  const m = await me($)
  if (!m) return
  const u = await $.session.usage()
  const rate = (k: string) => (u.rateLimits as any[]).find((r) => r.kind === k)?.percentUsed ?? null
  const alpha = await readAlpha($, m.run)
  const dead = !alphaAlive(alpha?.heartbeat ?? null, await $.clock.now())
  const five = rate('five_hour'), week = rate('seven_day')
  const pause = dead && usageAction(five, week) === 'pause'
  // The usage reading goes to the alpha too: its own numbers go stale while it idles.
  await update($, m, (p) => ({
    contextPct: u.context?.percent ?? null,
    usage: { fiveHour: five, week, at: new Date().toISOString() },
    ...(pause && ['working', 'rejected'].includes(p.status) ? { status: 'paused' as const } : {}),
  }))
}

// `claude --bg` does not pass the caller's environment to the session, so a pack the alpha started
// is recognised by its worktree folder `.claude/worktrees/wd-<name>` while a run is active.
// shortcut: any session opened in such a folder joins the current run; upgrade to a registered worktree list if stale worktrees bite.
const WORKTREE = /[\\/]\.claude[\\/]worktrees[\\/]wd-([A-Za-z0-9_-]{1,40})[\\/]?$/
export async function adoptWorktree($: Dollar): Promise<void> {
  if ((await getRole($)).role !== 'none') return
  const name = WORKTREE.exec(String(await $.session.cwd()))?.[1]
  const run = name ? await currentRun($) : null
  if (!name || !run) return
  const p = await readPack($, run, name)
  if (await liveOwner($, p)) return // another session runs this pack: a second window must not take it over
  await setRole($, { role: 'pack', run, name })
  briefPending = !p?.sessionId
}

let packTimer: { cancel: () => void } | null = null
// Tools, own session id and tick for a pack session: at session start, or right after watchdog-join.
export async function packActivate($: Dollar): Promise<void> {
  const m = await me($)
  if (!m) return
  await $.tool.register({ name: 'ask_alpha', description: 'Ask the alpha session a question, then stop and wait for the answer.', inputSchema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] }, isDeferred: false })
  await $.tool.register({ name: 'done', description: 'Sign off your work for review by the alpha.', inputSchema: { type: 'object', properties: { summary: { type: 'string' }, evidence: { type: 'string' } }, required: ['summary', 'evidence'] }, isDeferred: false })
  const sessionId: string = await $.session.id()
  // A pack the alpha started has no pack file yet; without one there is no gate and no status.
  if (await readPack($, m.run, m.name)) await update($, m, () => ({ sessionId }))
  else await writePack($, m.run, { ...newPack(m.name), sessionId })
  packTimer?.cancel()
  packTimer = $.clock.every(30_000, () => { void tick($).catch(() => {}) })
}


export function registerPack(on: On): void {
  on('prompt.compose', ($, e, next) => compose($, e, next))
  on('classic.Stop', ($, e, next) => onStop($, e, next))
  on('tool.call', { tool: ASK }, ($, e) => onAsk($, e)).catch(() => ({ deny: 'watchdog: ask_alpha failed.' }))
  on('tool.call', { tool: DONE }, ($, e) => onDone($, e)).catch(() => ({ deny: 'watchdog: done failed.' }))
  on('tool.call', ($, e, next) => onProgress($, e, next)).catch(($, e, next) => next(e))
  on('prompt.submit', ($, e, next) => onSubmit($, e, next))
}
