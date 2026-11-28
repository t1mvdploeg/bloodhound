import type { Register } from 'claude-code'
import { LIMITS } from './types'
import type { AlphaFile, PackFile } from './types'
import { alphaAlive, needsHandover, summaryLine, usageAction } from './rules'
import { howls, startable } from './heartbeat'
import { appendLog, currentRun, slug, safeId, limitsFor, listPacks, newPack, readAlpha, readPack, readRun, readVerdict, runDir, setCurrentRun, writeAlpha, writeJson, writePack, writeVerdict } from './runs'
import { getRole, setRole } from './role'
import { openPanes } from './panes'
import { stop } from './commands'
import { esc } from './pack'

type On = Parameters<Register>[0]
// Loose on purpose (like pack.ts): the functions are tested with an in-memory `$`.
type Dollar = any

export const START = 'mcp__bloodhound__start_run'
export const RESUME = 'mcp__bloodhound__resume_run'
export const ADD_PACK = 'mcp__bloodhound__add_pack'
export const VERDICT = 'mcp__bloodhound__verdict'
const RESUME_GRACE_MS = 120_000
const EMPTY = { contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null }

// null unless this session is the alpha of a run.
async function alphaRun($: Dollar): Promise<string | null> {
  const r = await getRole($)
  return r.role === 'alpha' ? r.run : null
}

// Notices go through the model (the alpha skill decides), all of one tick in one submit; a failed submit must not break the tick.
async function wake($: Dollar, notices: string[]): Promise<void> {
  if (notices.length) await $.prompt.submit({ text: notices.join('\n') }).catch(() => {})
}

// When the alpha's own reading last changed (see tick).
let own: { five: number | null; week: number | null; at: number } = { five: null, week: null, at: 0 }

export async function tick($: Dollar): Promise<void> {
  const run = await alphaRun($)
  if (!run) return
  const a = await readAlpha($, run)
  if (!a) return
  // A newer alpha took the run over (handover): this session stops being the alpha and goes quiet.
  if (a.sessionName !== (await $.session.id())) {
    await setRole($, { role: 'none', run: null, name: null })
    stopTimer()
    return
  }
  const now = await $.clock.now()
  const l = limitsFor(await readRun($, run))
  const u = await $.session.usage()
  const rl = (k: string) => (u.rateLimits as any[]).find((r) => r.kind === k)
  const ownFive = rl('five_hour')?.percentUsed ?? null
  const ownWeek = rl('seven_day')?.percentUsed ?? null
  const ctx = u.context?.percent ?? null
  const fiveReset: string | null = rl('five_hour')?.resetsAt ?? null
  const weekReset: string | null = rl('seven_day')?.resetsAt ?? null
  const resetsAt = fiveReset ?? weekReset
  // The alpha's own numbers go stale while it idles (no request, no new reading): they count as fresh only when they changed.
  if (own.five !== ownFive || own.week !== ownWeek) own = { five: ownFive, week: ownWeek, at: now }
  const packs = await listPacks($, run)
  // Take the highest fresh reading (alpha's own and its packs'), so no reading can talk the guard down.
  const max = (x: number | null, y: number | null) => (x === null ? y : y === null ? x : Math.max(x, y))
  const isFresh = (at: number) => at <= now + 5_000 && now - at <= l.aliveMs
  const ownFresh = isFresh(own.at)
  let five: number | null = ownFresh ? ownFive : null, week: number | null = ownFresh ? ownWeek : null
  let any = ownFresh
  for (const p of packs) {
    const at = p.usage ? Date.parse(p.usage.at) : NaN
    if (p.usage && isFresh(at)) { five = max(five, p.usage.fiveHour); week = max(week, p.usage.week); any = true }
  }
  if (!any) { five = ownFive; week = ownWeek } // no fresh reading anywhere: a stale one beats none
  const n: NonNullable<AlphaFile['notified']> = { ...a.notified }
  const next: AlphaFile = { ...a, heartbeat: new Date(now).toISOString(), contextPct: ctx, usage: { fiveHour: five, week, resetsAt }, notified: n }
  const act = usageAction(five, week, l)
  const peak = Math.max(five ?? 0, week ?? 0)
  const notices: string[] = []

  if (act === 'pause' && !a.paused) {
    // Resume at the reset of the window that caused the pause.
    const byWeek = (week ?? 0) >= l.pauseWeekAt
    const until = byWeek ? weekReset : fiveReset
    next.paused = { until, reason: `usage at ${peak}%`, by: byWeek ? 'week' : 'five' }
    await appendLog($, run, `${new Date(now).toISOString()} paused: usage at ${peak}%`)
    notices.push(`[bloodhound] usage at ${peak}%: run paused until ${until ?? 'unknown'}. Ping the user once.`)
  } else if (a.paused && ((a.paused.until && now > Date.parse(a.paused.until) + RESUME_GRACE_MS) ||
    (act !== 'pause' && (a.paused.by === 'week' ? week !== null && week < l.pauseWeekAt : five !== null && five < l.noNewAt)))) {
    next.paused = null
    await appendLog($, run, `${new Date(now).toISOString()} resumed`)
    for (const p of packs.filter((p) => p.sessionId && (p.status === 'paused' || p.status === 'working')))
      await $.session.send({ to: { sessionId: p.sessionId }, text: '[bloodhound] resume: the usage limit has reset. Continue your brief.' }).catch(() => {})
    notices.push('[bloodhound] run resumed. Ping the user once.')
  } else if (!a.paused && act === 'ok') {
    // Packs that paused themselves while no alpha was alive: nobody else would wake them.
    for (const p of packs.filter((p) => p.sessionId && p.status === 'paused'))
      await $.session.send({ to: { sessionId: p.sessionId }, text: '[bloodhound] resume: the usage limit has reset. Continue your brief.' }).catch(() => {})
  }

  if (act === 'no-new') {
    if (!n.noNew) { n.noNew = true; notices.push(`[bloodhound] usage at ${five}%: start no new packs.`) }
  } else if (act === 'ok') n.noNew = false

  if (needsHandover(ctx, l)) {
    if (!n.handover) { n.handover = true; notices.push(`[bloodhound] your context is at ${ctx}%. Write the handover and start a fresh alpha (see the alpha skill).`) }
  } else n.handover = false

  const stuck = packs.filter((p) => p.status === 'stuck').map((p) => p.name)
  for (const s of stuck.filter((s) => !(n.stuck ?? []).includes(s))) notices.push(`[bloodhound] ${s} is stuck and needs a decision.`)
  n.stuck = stuck // a pack that recovers drops out, so getting stuck again is reported again

  // Heartbeat notices: each pack flag is written before its wake, like the alpha flags below.
  const marks: [string, NonNullable<PackFile['notified']>][] = []
  for (const h of howls(packs, now, l)) { notices.push(h.text); marks.push([h.name, { howlAt: new Date(now).toISOString() }]) }
  for (const h of startable(packs)) { notices.push(h.text); marks.push([h.name, { canStart: true }]) }
  await writeAlpha($, run, next) // flags first: a crash in a notice must not repeat it
  for (const [name, flag] of marks) {
    // Re-read so a pack's own write between listPacks and now is not lost; updatedAt and sessionId stay as they are.
    const p = await readPack($, run, name)
    if (p) await writePack($, run, { ...p, notified: { ...p.notified, ...flag } })
  }
  await wake($, notices)
}

let timer: { cancel: () => void } | null = null
function stopTimer(): void { timer?.cancel(); timer = null }
function startTimer($: Dollar): void {
  timer?.cancel()
  timer = $.clock.every(30_000, () => { void tick($).catch(() => {}) })
}

const PACK_DENY = { deny: 'bloodhound: a pack session cannot become the alpha.' }

export async function onStart($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  if ((await getRole($)).role === 'pack') return PACK_DENY
  const cur = await currentRun($)
  if (cur) return { result: `A run is active: ${cur}. Use resume_run.` }
  const now = await $.clock.now()
  const iso = new Date(now).toISOString()
  const goal = String(e.goal ?? '')
  const id = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 13)}${iso.slice(14, 16)}-${slug(goal, 24) || 'run'}` // minute in the id: the same goal later is a new run folder
  const dir = await runDir($, id)
  // Only known keys with finite numbers: a bad value would turn a guard into NaN and switch it off.
  const given = e.limits && typeof e.limits === 'object' ? Object.entries(e.limits).filter(([k, v]) => k in LIMITS && Number.isFinite(v)) : []
  const limits = given.length ? Object.fromEntries(given) : null
  await writeJson($, `${dir}/run.json`, { id, goal, createdAt: iso, mandate: String(e.mandate ?? ''), decisions: e.decisions ?? [], criteria: e.criteria ?? [], ...(limits ? { limits } : {}) })
  await appendLog($, id, `${iso} run started: ${goal}`)
  await setCurrentRun($, id)
  await writeAlpha($, id, { ...EMPTY, sessionName: await $.session.id(), heartbeat: iso })
  await setRole($, { role: 'alpha', run: id, name: null })
  startTimer($)
  await openPanes($)
  return { result: `Run ${id} started. Folder: ${dir}` }
}

export async function onResume($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  if ((await getRole($)).role === 'pack') return PACK_DENY
  const id = String(e.id ?? '')
  const run = id ? await readRun($, id).catch(() => null) : null
  if (!run) return { deny: `bloodhound: no run ${id}.` }
  const cur = await currentRun($)
  if (cur && cur !== id) {
    const ca = await readAlpha($, cur).catch(() => null)
    if (ca && alphaAlive(ca.heartbeat, await $.clock.now(), limitsFor(await readRun($, cur).catch(() => null)))) return { deny: `bloodhound: run ${cur} is active.` }
  }
  const a = await readAlpha($, id)
  // A live alpha is only taken over by itself or during a handover.
  if (a && alphaAlive(a.heartbeat, await $.clock.now(), limitsFor(run)) && a.sessionName !== (await $.session.id()) && !a.notified?.handover) {
    const handedOver = await $.fs.read(`${await runDir($, id)}/handover.md`).then(() => true, () => false)
    if (!handedOver) return { deny: `bloodhound: the alpha of run ${id} is still active.` }
  }
  await writeAlpha($, id, { ...EMPTY, ...a, sessionName: await $.session.id(), heartbeat: new Date(await $.clock.now()).toISOString() })
  await setCurrentRun($, id)
  await setRole($, { role: 'alpha', run: id, name: null })
  startTimer($)
  await openPanes($)
  const handover = await $.fs.read(`${await runDir($, id)}/handover.md`).catch(() => '')
  return { result: `${handover}\n${summaryLine(await listPacks($, id), await readAlpha($, id))}`.trim() }
}

// Called from the one session.start hook in register.tsx.
export async function alphaStart($: Dollar): Promise<void> {
  // Tools in every session: a plain session becomes the alpha by calling start_run.
  await $.tool.register({ name: 'start_run', description: 'Start a bloodhound run and become its alpha session.', inputSchema: { type: 'object', properties: { goal: { type: 'string' }, mandate: { type: 'string' }, criteria: { type: 'array', items: { type: 'string' } }, decisions: { type: 'array', items: { type: 'string' } }, limits: { type: 'object', description: 'Optional overrides of the defaults, e.g. { packHandoverAt, silentMin, maxRejections, handoverAt }.' } }, required: ['goal', 'mandate', 'criteria', 'decisions'] }, isDeferred: false })
  await $.tool.register({ name: 'resume_run', description: 'Resume an existing bloodhound run as its alpha session.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, isDeferred: false })
  await $.tool.register({ name: 'stop_run', description: 'End the active bloodhound run and release its packs (alpha only, or any session when the alpha is gone).', inputSchema: { type: 'object', properties: {} }, isDeferred: false })
  const str = { type: 'string' }
  await $.tool.register({ name: 'add_pack', description: 'Register a pack (a work session) before you start it. A session only becomes a pack that is registered here.', inputSchema: { type: 'object', properties: { name: str, kind: { type: 'string', enum: ['build', 'research'] }, cwd: str, dependsOn: { type: 'array', items: str }, fields: { type: 'array', items: str }, report: str }, required: ['name', 'kind', 'cwd'] }, isDeferred: false })
  await $.tool.register({ name: 'verdict', description: 'Approve or reject a pack. With piece it judges one checkpoint and the pack keeps working.', inputSchema: { type: 'object', properties: { pack: str, approved: { type: 'boolean' }, notes: str, commit: str, piece: str }, required: ['pack', 'approved', 'notes'] }, isDeferred: false })
  if (await alphaRun($)) { startTimer($); void tick($).catch(() => {}) }
}

const NOT_ALPHA = { deny: 'bloodhound: only the alpha can do this.' }

// The register: a session only becomes a pack that the alpha announced here (see adoptWorktree, adoptBrief).
export async function onAddPack($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await alphaRun($)
  if (!run) return NOT_ALPHA
  const name = String(e.name ?? '')
  try { safeId(name, 'pack name') } catch { return { deny: 'bloodhound: invalid pack name' } }
  if (e.kind !== 'build' && e.kind !== 'research') return { deny: 'bloodhound: kind must be build or research.' }
  // A research pack's report is read back by the mod, a build pack's worktree is how the mod adopts it.
  if (e.kind === 'research' && !(typeof e.report === 'string' && /\.md$/.test(e.report) && !/^([\\/]|[A-Za-z]:)/.test(e.report) && !e.report.split(/[\\/]/).includes('..') && Array.isArray(e.fields) && e.fields.length))
    return { deny: 'bloodhound: a research pack needs a relative report ending in .md (no ..) and a non-empty fields list.' }
  if (e.kind === 'build' && !String(e.cwd ?? '').split(String.fromCharCode(92)).join('/').endsWith(`.claude/worktrees/bh-${name}`))
    return { deny: `bloodhound: a build pack needs cwd ending in .claude/worktrees/bh-${name}.` }
  if (await readPack($, run, name)) return { deny: `bloodhound: pack ${name} is already registered.` }
  await writePack($, run, newPack(name, { kind: e.kind, cwd: e.cwd ?? null, dependsOn: e.dependsOn ?? [], fields: e.fields ?? [], report: e.report ?? null, status: 'planned' }))
  return { result: `Pack ${name} registered.` }
}

// The only way a pack gets approved or rejected: the verdict file, then the pack's status.
export async function onVerdict($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await alphaRun($)
  if (!run) return NOT_ALPHA
  const p = await readPack($, run, String(e.pack ?? ''))
  if (!p) return { deny: `bloodhound: no pack ${e.pack}.` }
  const piece: string | null = e.piece ?? null
  const whole = !piece
  // A whole verdict is the sign-off decision: only after the pack signed off (checkpoint verdicts are for pieces).
  if (whole && p.status !== 'review') return { deny: `bloodhound: ${p.name} has not signed off; use piece for a checkpoint verdict.` }
  const rejections = p.rejections + (whole && !e.approved ? 1 : 0)
  // round and rejections are in the file so they can be restored from it.
  const v = { pack: p.name, approved: !!e.approved, notes: String(e.notes ?? ''), commit: e.commit ?? null, piece, at: new Date(await $.clock.now()).toISOString(), round: ((await readVerdict($, run, p.name))?.round ?? 0) + 1, rejections }
  await writeVerdict($, run, v)
  // Re-read: the pack wrote its own progress meanwhile; only the verdict's fields are set.
  const cur = (await readPack($, run, p.name)) ?? p
  await writePack($, run, { ...cur, lastFromAlpha: v.notes, rejections, ...(whole ? { status: v.approved ? 'approved' : 'rejected', ...(v.approved ? { pinned: v.commit } : {}) } : {}) })
  const word = v.approved ? 'approved' : 'rejected'
  const head = whole ? `[bloodhound] verdict: ${word}` : `[bloodhound] checkpoint verdict: ${word} (${esc(piece)})`
  if (p.sessionId) await $.session.send({ to: { sessionId: p.sessionId }, text: `${head}\n${esc(v.notes)}` }).catch(() => {})
  const max = limitsFor(await readRun($, run)).maxRejections
  const limit = p.kind === 'research' ? Math.min(max, 2) : max
  const escalate = whole && !v.approved && rejections >= limit ? `\n[bloodhound] ${p.name} rejected ${rejections} times: ask the user instead of another round.` : ''
  return { result: `Verdict ${v.approved ? 'approved' : 'rejected'}${piece ? ` for ${piece}` : ''} recorded for ${p.name}.${escalate}` }
}

export const STOP = 'mcp__bloodhound__stop_run'

export async function onStopRun($: Dollar): Promise<{ result: string }> {
  const r = await stop($)
  stopTimer()
  return { result: r.text }
}

export function registerAlpha(on: On): void {
  on('tool.call', { tool: STOP }, ($) => onStopRun($)).catch(() => ({ deny: 'bloodhound: stop_run failed.' }))
  on('tool.call', { tool: START }, ($, e) => onStart($, e)).catch(() => ({ deny: 'bloodhound: start_run failed.' }))
  on('tool.call', { tool: RESUME }, ($, e) => onResume($, e)).catch(() => ({ deny: 'bloodhound: resume_run failed.' }))
  on('tool.call', { tool: ADD_PACK }, ($, e) => onAddPack($, e)).catch(() => ({ deny: 'bloodhound: add_pack failed.' }))
  on('tool.call', { tool: VERDICT }, ($, e) => onVerdict($, e)).catch(() => ({ deny: 'bloodhound: verdict failed.' }))
}
