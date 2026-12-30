import type { Register } from 'claude-code'
import { goodSegment } from './check'
import { LIMITS } from './types'
import type { AlphaFile, Limits, PackFile, RunFile, Verdict } from './types'
import { alphaAlive, needsHandover, rollCost, summaryLine, usageAction } from './rules'
import { howls, silent, startable } from './heartbeat'
import { intake, QUESTIONS } from './intake'
import { appendLog, locked, root, capsLine, cleanLimits, currentRun, readKennel, slug, safeId, SAFE_CWD, limitsFor, modelsFor, listPacks, newPack, readAlpha, readPack, readRun, modifyJson, modifyPack, readVerdict, runDir, setCurrentRun, writeAlpha, writeJson, writePack, writeVerdict } from './runs'
import { getRole, setRole } from './role'
import { openPanes } from './panes'
import { stop } from './commands'
import { BAD_COMMIT, esc, isFullHash } from './pack'
import { worktreeBranch, worktreeHead } from './git'
import { dirty, gitRaw, isAbs, runVerify } from './verify'
import { loosened } from './loosened'
import { readUnleash, settle, stintHolds, stintStep } from './stint'
import { approvedBuilds, LANDED, landedWords, plainBranch } from './landed'
import { dialogs, leave, stopPorts, stopSession } from './sessions'
import { onStartPack, reportCwdProject, reportWorktree } from './start'
import { onGuard } from './guard'
import { lateNotice, onHandoverAlpha, rootOf, takeoverNotice } from './handover'

type On = Parameters<Register>[0]
// Loose on purpose (like pack.ts): the functions are tested with an in-memory `$`.
type Dollar = any

export const START = 'mcp__bloodhound__start_run'
export const RESUME = 'mcp__bloodhound__resume_run'
export const ADD_PACK = 'mcp__bloodhound__add_pack'
export const START_PACK = 'mcp__bloodhound__start_pack'
export const VERDICT = 'mcp__bloodhound__verdict'
export const TELL = 'mcp__bloodhound__tell_pack'
const RESUME_GRACE_MS = 120_000
// A pack that waits this long for the alpha is told to the user: the alpha itself may be what hangs.
const WAIT_MS = 15 * 60_000
// No five-hour figure for this long while a pack works: the pause at the limit cannot fire, and the user should know.
const NO_USAGE_MS = 10 * 60_000
// A pack quiet for this many minutes is looked up in `claude agents` (a process start of about 1 s, so not for a pack that moves).
const DIALOG_MIN = 2
const EMPTY = { contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null }

// null unless this session is the alpha of a run.
async function alphaRun($: Dollar): Promise<string | null> {
  const r = await getRole($)
  return r.role === 'alpha' ? r.run : null
}

// Like alphaRun, but only the session that alpha.json names: an old alpha after a handover keeps the role until its next tick.
export async function currentAlphaRun($: Dollar): Promise<string | { deny: string }> {
  const run = await alphaRun($)
  if (!run) return { deny: 'bloodhound: only the alpha can do this.' }
  const a = await readAlpha($, run).catch(() => null)
  // An unreadable file is not a handover: say what is wrong, so nobody looks for another alpha.
  if (!a) return { deny: `bloodhound: ${await runDir($, run)}/alpha.json (and its .tmp) cannot be read as JSON. Repair the file, then retry.` }
  return a.sessionName === (await $.session.id()) ? run : { deny: 'bloodhound: another session is the alpha now.' }
}

// Notices go through the model (the alpha skill decides), all of one tick in one submit; a failed submit must not break the tick.
// Not awaited: a submit waits for an idle session, and a hung alpha must not stop the ticks.
function wake($: Dollar, notices: string[]): void {
  if (notices.length) void $.prompt.submit({ text: notices.join('\n') }).catch(() => {})
}

// A handover (onResume) may have written a new sessionName since the tick read alpha.json: never write the old one back.
async function save($: Dollar, run: string, a: AlphaFile, next: AlphaFile): Promise<boolean> {
  if ((await readAlpha($, run))?.sessionName !== a.sessionName || (await currentRun($)) !== run) return false
  await writeAlpha($, run, next)
  return true
}

// bloodhound-desk asks for a stop by writing this file (a JSON object { run, at, by }); an empty file is no request.
export const STOP_REQUEST = 'stop-request.json'
const STOP_MAX_AGE_MS = 600_000
const STOP_SKEW_MS = 60_000
// True when a valid request for this run is waiting. A request is emptied as soon as it is read: `$.fs` cannot delete.
// `by` is never checked or logged: it is text from a file anyone can write.
async function stopAsked($: Dollar, run: string, createdAt: string | undefined, now: number): Promise<boolean> {
  const path = `${await root($)}/${STOP_REQUEST}`
  // A link would make the emptying below write through to its target.
  if ((await Promise.resolve().then(() => $.fs.stat(path)).catch(() => null))?.isLink) return false
  let req: any
  try { req = JSON.parse((await $.fs.read(path)).replace(/^\uFEFF/, '')) } catch { return false } // the desk strips a BOM too
  if (!req || typeof req !== 'object' || Array.isArray(req)) return false
  // Only the current run's alpha consumes a request: an old alpha must leave it for the live one.
  if ((await currentRun($)) !== run) return false
  await $.fs.write(path, '')
  const at = Date.parse(String(req.at))
  const started = createdAt ? Date.parse(createdAt) : NaN
  const reason = !Number.isFinite(at) || at > now + STOP_SKEW_MS ? 'bad time'
    : now - at > STOP_MAX_AGE_MS || (Number.isFinite(started) && at < started) ? 'too old'
    : req.run !== run ? 'other run' : null
  if (!reason) return true
  // Log only into an existing run with a valid id: a bad `run` must never create anything under runs/.
  const target = typeof req.run === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(req.run) && (await readRun($, req.run).catch(() => null)) ? req.run : null
  if (target) await appendLog($, target, `${new Date(now).toISOString()} stop request from bloodhound-desk ignored (${reason})`).catch(() => {})
  return false
}

// Packs in these states wait for someone else; every other pack is woken after a pause.
const QUIET = ['review', 'approved', 'waiting', 'handover', 'planned', 'stuck']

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
    const took = takeoverNotice(run)
    // The hunt goes on in the new terminal: this one closes itself, and only says so when it cannot.
    if (took) void leave($).then((ok) => { if (!ok) wake($, [took]) })
    return
  }
  const now = await $.clock.now()
  // Heartbeat first: a throw further down must not let every pack gate open after aliveMs.
  if (!(await save($, run, a, { ...a, heartbeat: new Date(now).toISOString() }))) return
  const rf = await readRun($, run)
  if (await stopAsked($, run, rf?.createdAt, now).catch(() => false)) {
    const r = await stop($, 'asked from bloodhound-desk').catch(() => null)
    // A failed or refused stop leaves the hunt running: keep the timer, log it and tell the alpha to stop it itself.
    if (!r || !r.stopped) {
      await appendLog($, run, `${new Date(now).toISOString()} stop request from bloodhound-desk failed`).catch(() => {})
      wake($, ['[bloodhound] the user asked to stop the hunt from bloodhound-desk, but the stop failed. Call stop_run.'])
      return
    }
    stopTimer()
    wake($, [`[bloodhound] the user stopped the hunt from bloodhound-desk. Tell the user, then do the cleanup list:\n${r.text}`])
    return
  }
  const l = limitsFor(rf)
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
  // `at` moves only when the numbers do, like the packs' usage.
  const at = a.usage?.at && a.usage.fiveHour === five && a.usage.week === week ? a.usage.at : new Date(now).toISOString()
  const next: AlphaFile = { ...a, heartbeat: new Date(now).toISOString(), contextPct: ctx, usage: { fiveHour: five, week, resetsAt, fiveResetsAt: fiveReset, weekResetsAt: weekReset, at }, cost: rollCost(a.cost, u.cost?.usd ?? null, a.sessionName), notified: n }
  const act = usageAction(five, week, l)
  const notices: string[] = [], clock: string[] = []

  if (act === 'pause' && !a.paused) {
    // Resume at the reset of the window that caused the pause.
    const byWeek = (week ?? 0) >= l.pauseWeekAt
    const until = byWeek ? weekReset : fiveReset
    const hit = `${(byWeek ? week : five) ?? 0}% (${byWeek ? 'week' : '5-hour'})`
    next.paused = { until, reason: `usage at ${hit}`, by: byWeek ? 'week' : 'five' }
    await appendLog($, run, `${new Date(now).toISOString()} paused: usage at ${hit}`)
    notices.push(`[bloodhound] usage at ${hit}: hunt paused until ${until ?? 'unknown'}. The pane shows it: send no push notification.`)
  } else if (a.paused && ((a.paused.until && now > Date.parse(a.paused.until) + RESUME_GRACE_MS) ||
    (act !== 'pause' && (a.paused.by === 'week' ? week !== null && week < l.pauseWeekAt : five !== null && five < l.noNewAt)))) {
    next.paused = null
    await appendLog($, run, `${new Date(now).toISOString()} resumed`)
    for (const p of packs.filter((p) => p.sessionId && !QUIET.includes(p.status)))
      await $.session.send({ to: { sessionId: p.sessionId }, text: '[bloodhound] resume: the usage limit has reset. Continue your brief.' }).catch(() => {})
    notices.push('[bloodhound] hunt resumed. The pane shows it: send no push notification.')
  } else if (!a.paused && act === 'ok') {
    // Packs that paused themselves while no alpha was alive: nobody else would wake them.
    for (const p of packs.filter((p) => p.sessionId && p.status === 'paused'))
      await $.session.send({ to: { sessionId: p.sessionId }, text: '[bloodhound] resume: the usage limit has reset. Continue your brief.' }).catch(() => {})
  }

  const unleash = readUnleash(rf?.unleash)
  if (unleash) {
    const step = stintStep(settle(a.stint, unleash), { deltaMs: now - Date.parse(a.heartbeat), paused: !!(a.paused || next.paused), week, at: now, weekResetsAt: weekReset }, unleash, l.aliveMs)
    next.stint = step.next
    notices.push(...step.notices)
    clock.push(...step.log)
  }

  if (act === 'no-new') {
    if (!n.noNew) { n.noNew = true; notices.push(`[bloodhound] usage at ${five}%: start no new packs.`) }
  } else if (act === 'ok') {
    // After a reset nobody else tells the alpha it may start packs again (run 20261218-0605).
    if (n.noNew) notices.push(`[bloodhound] usage back below ${l.noNewAt}%: you may start new packs again.`)
    n.noNew = false
  }

  // Without a figure usageAction says ok. Only a notice, no stop: an API key never has one, and right after a reset it is gone until the next request.
  // Fresh or not: a pack whose figure stays the same for minutes still has one.
  const busy = packs.filter((p) => p.sessionId && ['working', 'rejected', 'pups'].includes(p.status) && now - Date.parse(p.updatedAt) <= l.aliveMs)
  if (five !== null || ownFive !== null || busy.some((p) => p.usage && p.usage.fiveHour !== null)) {
    if (n.noUsage?.told) notices.push('[bloodhound] the five-hour usage figure is back: the limits are watched again.')
    n.noUsage = null
  } else if (!a.paused && busy.length) {
    const since = n.noUsage?.since ?? new Date(now).toISOString()
    // No step since the figure went: no request either (a long build), so a missing figure says nothing yet.
    const told = !!n.noUsage?.told || (now - Date.parse(since) >= NO_USAGE_MS && busy.some((p) => Date.parse(p.lastProgressAt) > Date.parse(since)))
    if (told && !n.noUsage?.told) {
      notices.push('[bloodhound] no five-hour usage figure for 10 min: the hunt cannot pause at the limit. Ping the user once.')
      await appendLog($, run, `${new Date(now).toISOString()} no five-hour usage figure for 10 min`).catch(() => {})
    }
    n.noUsage = { since, told }
  } else if (!n.noUsage?.told) n.noUsage = null

  if (needsHandover(ctx, l)) {
    if (!n.handover) { n.handover = true; notices.push(`[bloodhound] your context is at ${ctx}%. Call handover_alpha with the handover text (see the alpha skill).`) }
  } else n.handover = false

  const late = lateNotice(run, now)
  if (late) notices.push(late)

  // A stuck pack tells the alpha itself (pack.ts onStop); no second notice here.
  // Heartbeat notices: each pack flag is written before its wake, like the alpha flags below.
  const marks: [string, NonNullable<PackFile['notified']>][] = []
  // No howls while the run is paused (or just resumed): silence is expected until the packs got their wake.
  if (!a.paused && !next.paused) for (const h of howls(packs, now, l)) { notices.push(h.text); marks.push([h.name, { howlAt: new Date(now).toISOString() }]) }
  for (const h of startable(packs)) { notices.push(h.text); marks.push([h.name, { canStart: true }]) }
  // A wait starts when a tick first sees it; a new question, sign-off, answer or verdict is a new wait.
  const waits: NonNullable<typeof n.waits> = {}
  const waited: string[] = [], moved: string[] = []
  for (const p of packs.filter((p) => p.status === 'review' || p.status === 'waiting')) {
    const key = `${p.status} ${(p.status === 'waiting' ? p.question : p.signedCommit) ?? ''} ${p.alphaMessages?.at(-1)?.at ?? ''}`
    const w = n.waits?.[p.name]?.key === key ? { ...n.waits[p.name]! } : { key, since: new Date(now).toISOString() }
    // A usage pause is no waiting for the alpha: the clock starts again after it.
    if (a.paused || next.paused) w.since = new Date(now).toISOString()
    else if (!w.told && now - Date.parse(w.since) > WAIT_MS) { w.told = true; waited.push(p.name) }
    // Told by a version before 0.16, which showed every question under NEEDS YOU: it belongs there still.
    if (w.told && p.status === 'waiting' && p.question && p.forUser === undefined && !waited.includes(p.name)) moved.push(p.name)
    waits[p.name] = w
  }
  n.waits = waits
  if (!(await save($, run, a, next))) return // flags first: a crash in a notice must not repeat it
  for (const line of clock) await appendLog($, run, `${new Date(now).toISOString()} ${line}`).catch(() => {})
  for (const name of [...waited, ...moved]) await modifyPack($, run, name, (p) => (p.status === 'waiting' && p.question ? { ...p, forUser: p.forUser ?? p.question } : p))
  for (const name of waited) {
    const text = `${name} has waited 15 min for the alpha`
    void Promise.resolve().then(() => $.ui.notify(`bloodhound: ${text}`)).catch(() => {})
    // An open question with no answer: the alpha may be waiting for a user who left, and nothing else wakes it.
    if (packs.find((p) => p.name === name)?.status === 'waiting') notices.push(`[bloodhound] ${name} has waited 15 min for an answer. With the user? Park the question (references/user-away.md).`)
    await appendLog($, run, `${new Date(now).toISOString()} ${text}`).catch(() => {})
  }
  for (const [name, flag] of marks) {
    // Re-read so a pack's own write between listPacks and now is not lost; updatedAt and sessionId stay as they are.
    await modifyPack($, run, name, (p) => ({ ...p, notified: { ...p.notified, ...flag } }))
  }
  wake($, notices)
  if (!a.paused && !next.paused) await tellDialogs($, run, packs, now, l)
}

// After the saves: `claude agents` may take seconds. One notice per silence, like the howl, but long before it.
async function tellDialogs($: Dollar, run: string, packs: PackFile[], now: number, l: Limits): Promise<void> {
  const quiet = packs.filter((p) => p.sessionId && silent(p, now, { ...l, silentMin: DIALOG_MIN })
    && !(p.notified?.blockedAt && Date.parse(p.notified.blockedAt) >= Date.parse(p.lastProgressAt)))
  if (!quiet.length) return
  const open = await dialogs($)
  for (const p of quiet) {
    const what = open.get(p.sessionId!)
    if (!what) continue
    const at = new Date(now).toISOString()
    await modifyPack($, run, p.name, (x) => ({ ...x, notified: { ...x.notified, blockedAt: at } }))
    await appendLog($, run, `${at} ${p.name} stands still at a dialog (${what})`).catch(() => {})
    wake($, [`[bloodhound] ${p.name} stands still at a dialog (${what}): only the user can answer it (claude attach ${p.sessionId!.slice(0, 8)}). Ping the user once.`])
  }
}

let timer: { cancel: () => void } | null = null
function stopTimer(): void { timer?.cancel(); timer = null }
// A tick that takes longer than 30 s (a slow machine) is not started twice: two at once cut alpha.json short.
let ticking = false
function guardedTick($: Dollar): void {
  if (ticking) return
  ticking = true
  void tick($).catch(() => {}).finally(() => { ticking = false })
}
function startTimer($: Dollar): void {
  timer?.cancel()
  timer = $.clock.every(30_000, () => guardedTick($))
}

// The top of the project, also when Claude was started in a folder inside it or in one of the plugin's worktrees.
async function projectRoot($: Dollar): Promise<string | null> {
  const cwd = await Promise.resolve().then(() => $.session.cwd()).catch(() => null)
  if (!cwd) return null
  const root = rootOf(String(cwd)), top = await gitRaw($, root, ['rev-parse', '--show-toplevel'])
  return (top?.exitCode === 0 && top.stdout.trim()) || root
}

// Where approved work should land. No branch (detached, no git): null, and the landing check says it cannot tell.
async function projectNow($: Dollar): Promise<Pick<RunFile, 'root' | 'base'>> {
  const root = await projectRoot($)
  if (!root) return {}
  return { root, base: await worktreeBranch($, root).catch(() => null) }
}

// A correction round keeps the answers of the hunt it corrects; what it is for and what must come out are always new.
function followed(old: RunFile, answers: any): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(answers && typeof answers === 'object' ? answers : {}) }
  for (const [k, v] of Object.entries(old.answers ?? {}))
    if (k !== 'purpose' && k !== 'result' && !String(out[k] ?? '').trim()) out[k] = `From ${old.id}: ${v.replace(/^From \S+: /, '')}`
  return out
}

const PACK_DENY = { deny: 'bloodhound: a pack session cannot become the alpha.' }

export async function onStart($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  if (['pack', 'retired'].includes((await getRole($)).role)) return PACK_DENY
  const cur = await currentRun($)
  if (cur) return { result: `A run is active: ${cur}. Use resume_run.` }
  let answers = e.answers
  if (e.follows != null) {
    const old = await readRun($, String(e.follows)).catch(() => null)
    if (!old) return { deny: `bloodhound: no run ${esc(String(e.follows))} to follow.` }
    answers = followed(old, e.answers)
  }
  if (e.unleash != null) {
    const week: number | null = await Promise.resolve().then(() => $.session.usage()).then((u: any) => u.rateLimits?.find((r: any) => r.kind === 'seven_day')?.percentUsed ?? null).catch(() => null)
    const bad = typeof e.unleash.unlimited !== 'boolean' || !isCap(e.unleash.weekCap)
    if (bad || (week !== null && week >= e.unleash.weekCap)) return { deny: `bloodhound: nothing started. ${week === null ? 'How much of the weekly limit is used is not known here' : `${week}% of the weekly limit is used now`}. Ask the user, then give unleash: { unlimited (true: never ask, false: ask every 8 hours of work), weekCap (percentage of the week it may go up to, 1 to 95, above what is used now) }.` }
  }
  const asked = intake(answers)
  if ('deny' in asked) return asked
  const now = await $.clock.now()
  const iso = new Date(now).toISOString()
  const goal = String(e.goal ?? '')
  const id = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 13)}${iso.slice(14, 16)}-${slug(goal, 24) || 'run'}` // minute in the id: the same goal later is a new run folder
  const dir = await runDir($, id)
  // Precedence: defaults < kennel < e.limits; maxPack and maxPups from the kennel are a ceiling e.limits can lower, not raise.
  const k = await readKennel($)
  const given = cleanLimits(e.limits)
  const limits: Partial<Limits> = { ...k.limits, ...given }
  for (const key of ['maxPack', 'maxPups'] as const) if (given[key] != null) limits[key] = Math.min(given[key]!, k.limits[key] ?? LIMITS[key])
  const run: RunFile = { id, goal, createdAt: iso, mandate: String(e.mandate ?? ''), decisions: e.decisions ?? [], criteria: e.criteria ?? [], limits, maxHeavy: k.maxHeavy, answers: asked.answers, away: e.away === true, models: modelsFor({ models: k.models } as RunFile), ...(e.follows != null ? { follows: String(e.follows) } : {}), ...(e.unleash != null ? { unleash: { hours: e.unleash.unlimited ? null : 8, weekCap: e.unleash.weekCap } } : {}), ...(await projectNow($)) }
  await writeJson($, `${dir}/run.json`, run)
  await appendLog($, id, `${iso} run started: ${goal}${run.follows ? ` (follows ${run.follows})` : ''}`)
  await setCurrentRun($, id)
  await writeAlpha($, id, { ...EMPTY, sessionName: await $.session.id(), heartbeat: iso })
  await setRole($, { role: 'alpha', run: id, name: null })
  startTimer($)
  await openPanes($)
  return { result: `Run ${id} started. Folder: ${dir}
${capsLine(run)}` }
}

export async function onResume($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  if (['pack', 'retired'].includes((await getRole($)).role)) return PACK_DENY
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
  if (a && alphaAlive(a.heartbeat, await $.clock.now(), limitsFor(run)) && a.sessionName !== (await $.session.id())) {
    const handedOver = await $.fs.read(`${await runDir($, id)}/handover.md`).then((t: string) => t.trim() !== '', () => false)
    if (!handedOver) return { deny: `bloodhound: the alpha of run ${id} is still active.` }
  }
  // A fresh alpha starts with an empty context: it must get its own handover notice later.
  await writeAlpha($, id, { ...EMPTY, ...a, sessionName: await $.session.id(), heartbeat: new Date(await $.clock.now()).toISOString(), notified: { ...a?.notified, handover: false } })
  await setCurrentRun($, id)
  await setRole($, { role: 'alpha', run: id, name: null })
  startTimer($)
  await openPanes($)
  const hp = `${await runDir($, id)}/handover.md`
  const handover: string = await $.fs.read(hp).catch(() => '')
  // Used once: $.fs has no rename, so copy it to handover-<time>.md and empty the original (a plain session must not take over a live alpha with it).
  if (handover.trim()) {
    await $.fs.write(`${await runDir($, id)}/handover-${new Date(await $.clock.now()).toISOString().replace(/[:.]/g, '-')}.md`, handover)
    await $.fs.write(hp, '')
  }
  const packs = await listPacks($, id)
  const log: string = await $.fs.read(`${await runDir($, id)}/log.md`).catch(() => '')
  const short = (t: string, max: number) => esc(t).split('\n').join(' ').slice(0, max)
  // Before 0.13 (no answers in run.json) the alpha did not tag the user's corrections.
  const untagged = run.answers ? '' : `This hunt started before 0.13.0: the user's corrections may not be tagged "user decision", so read all of ${await runDir($, id)}/log.md.`
  const u = readUnleash(run.unleash), hold = u && stintHolds(settle(a?.stint, u))
  const kind = u ? `This is an unleash hunt: load the bloodhound:unleash skill now and follow it, and read leads.md in ${await runDir($, id)}.${hold ? ` The clock: ${hold}` : ''}` : ''
  const out = [kind, handover.trim(), summaryLine(packs, await readAlpha($, id)),
    ...packs.map((p) => {
      const commit = p.pinned ?? p.signedCommit
      const asked = ['waiting', 'review'].includes(p.status) && p.question
      return `- ${p.name}: ${p.kind}, ${p.status}${commit ? `, commit ${short(commit, 64)}` : ''}${asked ? `, asked: ${short(p.question!, 200)}` : ''}${p.taste === 'asked' ? `, screens: ${short((p.tasteScreens ?? []).join(', '), 600)}` : ''}`
    }),
    ...(log.trim() ? ['Last lines of log.md:', ...log.trim().split('\n').slice(-10).map((l) => short(l, 300))] : []), untagged].filter(Boolean).join('\n')
  await appendLog($, id, `${new Date(await $.clock.now()).toISOString()} hunt resumed by a new alpha (session ${String(await $.session.id()).slice(0, 8)})`).catch(() => {})
  return { result: `${out}
${capsLine(run)}` }
}

// Called from the one session.start hook in register.tsx.
export async function alphaStart($: Dollar): Promise<void> {
  // Tools in every session, behind ToolSearch (a plain session becomes the alpha by finding start_run); the alpha itself has them in its tool list.
  const isDeferred = !(await alphaRun($))
  await $.tool.register({ name: 'start_run', description: 'Start a bloodhound run and become its alpha session.', inputSchema: { type: 'object', properties: { goal: { type: 'string' }, mandate: { type: 'string' }, criteria: { type: 'array', items: { type: 'string' } }, answers: { type: 'object', description: `The user\'s answers, one non-empty string each: ${Object.entries(QUESTIONS).map(([k, q]) => `${k} (${q})`).join(' ')} The call is refused without it. Never an answer the user did not give; "Not asked, the user said earlier: ..." is valid.` }, away: { type: 'boolean', description: 'The user said they are away: then you may judge a new look for them. Change it later with set_away.' }, decisions: { type: 'array', items: { type: 'string' } }, follows: { type: 'string', description: 'A correction round: the run id of the hunt it corrects. Answers you leave out come from that hunt, except purpose and result.' }, unleash: { type: 'object', description: 'Only for an unleash hunt. Empty: starts nothing and says how much of the week is used.', properties: { unlimited: { type: 'boolean' }, weekCap: { type: 'number' } } }, limits: { type: 'object', description: 'Optional per-run overrides; maxPack and maxPups cannot go above the kennel caps (/bloodhound:kennel).' } }, required: ['goal', 'mandate', 'criteria', 'decisions'] }, isDeferred })
  await $.tool.register({ name: 'resume_run', description: 'Resume an existing bloodhound run as its alpha session.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, isDeferred })
  await $.tool.register({ name: 'stop_run', description: 'End the active bloodhound run and release its packs (alpha only, or any session when the alpha is gone).', inputSchema: { type: 'object', properties: {} }, isDeferred })
  const str = { type: 'string' }
  await $.tool.register({ name: 'add_pack', description: 'Register a pack (a work session) before you start it. A session only becomes a pack that is registered here.', inputSchema: { type: 'object', properties: { name: str, kind: { type: 'string', enum: ['build', 'research', 'check'] }, cwd: str, dependsOn: { type: 'array', items: str }, fields: { type: 'array', items: str }, report: str, model: str, verify: { type: 'string', description: 'The exact test command, as bash runs it in the worktree root; no pipe and no `|| true`, they hide a failure. Calling add_pack again for an open build pack changes only this. The mod runs it itself at the approval.' }, verifyBy: { type: 'string', enum: ['alpha'], description: 'Only for tests that take longer than 10 minutes: you run them and give the result with the verdict.' }, taste: { type: 'boolean', description: 'A new look: the pack makes one screen first and waits until the user has judged it.' }, evidence: { type: 'string', enum: ['screens'] }, ports: { type: 'array', items: { type: 'integer' }, description: 'Dev-server ports this pack (and its pups) may use; on approval the mod stops what listens there.' } }, required: ['name', 'kind', 'cwd'] }, isDeferred })
  await $.tool.register({ name: 'start_pack', description: 'Start a registered pack: makes a build pack its worktree (from a commit, if given) and copies the project local settings, writes the brief to the run folder and starts claude --bg in the pack folder.', inputSchema: { type: 'object', properties: { pack: str, brief: { type: 'string', description: 'The whole brief.' }, from: { type: 'string', description: 'Full commit hash a new build worktree starts from (default: the project HEAD).' }, model: str }, required: ['pack', 'brief'] }, isDeferred })
  await $.tool.register({ name: 'tell_pack', description: 'Send a message to a pack session (answers, re-briefs, extra work). The text goes into the rules the pack sees as from the alpha, also after a handover.', inputSchema: { type: 'object', properties: { pack: str, text: str, keepQuestion: { type: 'boolean', description: 'The question of this pack is still with the user: it stays under NEEDS YOU, also after the sign-off.' } }, required: ['pack', 'text'] }, isDeferred })
  await $.tool.register({ name: 'go_on', description: "The user's answer to the clock of an unleash hunt (alpha only): go on or finish. Never without their own answer.", inputSchema: { type: 'object', properties: { go: { type: 'boolean' }, unlimited: { type: 'boolean', description: 'With go: never ask again.' }, weekCap: { type: 'number', description: 'Another share of the week, 1 to 95, when the user names one.' } }, required: ['go'] }, isDeferred })
  await $.tool.register({ name: 'set_away', description: 'The user leaves or is back (alpha only). While away you may judge a new look yourself.', inputSchema: { type: 'object', properties: { away: { type: 'boolean' } }, required: ['away'] }, isDeferred })
  await $.tool.register({ name: 'needs_user', description: 'Pass a question of a pack on to the user (alpha only): it moves to NEEDS YOU in the pane until you answer the pack.', inputSchema: { type: 'object', properties: { pack: str, question: { type: 'string', description: 'The choice in one line, as the user should read it.' }, answered: { type: 'boolean', description: 'Instead of question: the user answered a parked question, take it away.' } }, required: ['pack'] }, isDeferred })
  await $.tool.register({ name: 'check_landed', description: 'After the merge (alpha only): looks per approved build pack whether its commit is on the branch the hunt started from and, when the project is on that branch and clean, runs each verify command once there. Merges and pushes nothing. Can take 10 minutes per command.', inputSchema: { type: 'object', properties: {} }, isDeferred })
  await $.tool.register({ name: 'verdict', description: 'Approve or reject a pack. A whole verdict on a build pack needs commit, a rejection too. The mod runs the verify command of the pack itself (up to 10 minutes) and refuses an approval when it fails. With piece "taste" it passes on what the user said about the first screen of a new look.', inputSchema: { type: 'object', properties: { pack: str, approved: { type: 'boolean' }, notes: str, commit: str, piece: { type: 'string', enum: ['taste'] }, by: { type: 'string', enum: ['user', 'alpha'], description: 'With piece: who judged the look. An approval by alpha only while the user is away.' }, verify: { type: 'string', description: "Only when asked: the verify command of a pack you did not register yourself, or 'none' when it has none and the brief agrees." }, loosened: { type: 'string', description: 'Only when asked: why each removed, skipped or changed test the mod listed is fine.' }, tests: { type: 'object', description: "Only for a pack with verifyBy 'alpha': your own run of its verify command.", properties: { commit: str, passed: { type: 'boolean' }, summary: str }, required: ['commit', 'passed', 'summary'] } }, required: ['pack', 'approved', 'notes'] }, isDeferred })
  await $.tool.register({ name: 'handover_alpha', description: 'Hand the run to a fresh alpha (alpha only): writes handover.md and opens a new terminal that resumes the run.', inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'The handover: state, open questions, status per pack, next steps, and every correction or preference the user gave.' }, force: { type: 'boolean', description: 'Open a terminal again after one that failed to start.' } }, required: ['text'] }, isDeferred })
  if (await alphaRun($)) { startTimer($); guardedTick($) }
}

// The register: a session only becomes a pack that the alpha announced here (see adoptWorktree, adoptBrief).
export async function onAddPack($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  const name = String(e.name ?? '')
  try { safeId(name, 'pack name') } catch { return { deny: 'bloodhound: invalid pack name' } }
  if (e.kind !== 'build' && e.kind !== 'research' && e.kind !== 'check') return { deny: 'bloodhound: kind must be build, research or check.' }
  if (e.verify != null && (typeof e.verify !== 'string' || !e.verify.trim())) return { deny: 'bloodhound: verify must be the exact test command.' }
  if (e.evidence != null && e.evidence !== 'screens') return { deny: 'bloodhound: evidence can only be screens.' }
  if (e.ports != null && !(Array.isArray(e.ports) && e.ports.length <= 10 && e.ports.every((n: unknown) => Number.isInteger(n) && (n as number) >= 1024 && (n as number) <= 65535)))
    return { deny: 'bloodhound: ports must be a list of at most 10 whole numbers from 1024 to 65535.' }
  // A port belongs to one open pack, or an approval of one would stop the other's server.
  const taken = e.ports?.length ? (await listPacks($, run)).filter((x) => x.name !== name && x.status !== 'approved' && x.ports?.some((n) => e.ports.includes(n))) : []
  if (taken.length) return { deny: `bloodhound: port ${taken[0]!.ports!.find((n) => e.ports.includes(n))} is already given to pack ${taken[0]!.name}.` }
  if (e.verifyBy != null && (e.verifyBy !== 'alpha' || e.verify == null)) return { deny: "bloodhound: verifyBy can only be 'alpha', together with verify, for tests that take longer than 10 minutes." }
  if (e.taste != null && (typeof e.taste !== 'boolean' || (e.taste && e.kind !== 'build'))) return { deny: 'bloodhound: taste is true or false, and only for a build pack.' }
  if (e.verify != null && e.kind !== 'build') return { deny: 'bloodhound: only a build pack has a verify command.' }
  if (e.model != null && (typeof e.model !== 'string' || !e.model.trim())) return { deny: 'bloodhound: model must be a non-empty string.' }
  // A research or check pack's report is read back by the mod, a build pack's worktree is how the mod adopts it.
  const goodReport = (r: unknown) => typeof r === 'string' && /\.md$/.test(r) && !/^([\\/]|[A-Za-z]:)/.test(r) && !r.split(/[\\/]/).includes('..')
  if (e.kind === 'research' && !(goodReport(e.report) && Array.isArray(e.fields) && e.fields.length))
    return { deny: 'bloodhound: a research pack needs a relative report ending in .md (no ..) and a non-empty fields list.' }
  // A check report is stored with forward slashes and must sit in a folder of its own: the write gate opens that folder, never the project root, .git or .claude.
  const report = typeof e.report === 'string' ? e.report.split(String.fromCharCode(92)).join('/').split('/').filter((x: string) => x && x !== '.').join('/') : ''
  const folder = report.split('/').slice(0, -1)
  if (e.kind === 'check' && !(goodReport(e.report) && folder.length && report.split('/').every(goodSegment)))
    return { deny: 'bloodhound: a check pack needs a relative report ending in .md (no ..) in a folder of its own (plain names: letters, digits, _ - . and space; no leading dot, no trailing dot or space).' }
  if (e.kind === 'check' && (!SAFE_CWD.test(String(e.cwd ?? '')) || /^[\\/]{2}/.test(String(e.cwd)) || String(e.cwd).split(/[\\/]/).includes('..')))
    return { deny: 'bloodhound: a check pack cwd must be a plain local folder.' }
  if (e.kind === 'build' && !String(e.cwd ?? '').split(String.fromCharCode(92)).join('/').endsWith(`.claude/worktrees/bh-${name}`))
    return { deny: `bloodhound: a build pack needs cwd ending in .claude/worktrees/bh-${name}.` }
  if (e.kind === 'build' && !SAFE_CWD.test(String(e.cwd ?? ''))) return { deny: 'bloodhound: a build pack cwd may only hold letters, digits, space and _ . : / \\ -.' }
  const old = await readPack($, run, name)
  // Registering a check pack again (new headAtStart) is allowed until it is approved.
  const again = old?.kind === 'check' && e.kind === 'check' && old.status !== 'approved'
  // The test command of an open pack can be put right (too slow, not bash): without this it could never be approved.
  if (old?.kind === 'build' && e.kind === 'build' && e.verify != null && old.status !== 'approved' && (e.verify !== old.verify || (e.verifyBy ?? null) !== (old.verifyBy ?? null))) {
    const no = await tampered($, run, old, old.verify, await absolute($, String(e.cwd)))
    if (no) return { deny: no }
    await modifyPack($, run, name, (x) => ({ ...x, verify: e.verify, verifyBy: e.verifyBy ?? null }))
    await remember($, run, { ...old, verify: e.verify, verifyBy: e.verifyBy ?? null })
    await appendLog($, run, `${new Date(await $.clock.now()).toISOString()} pack ${name}: test command changed`).catch(() => {})
    return { result: `Test command of ${name} changed, nothing else. Its brief still names the old one: tell it with tell_pack unless it has signed off.` }
  }
  if (old && !again) return { deny: `bloodhound: pack ${name} is already registered.` }
  // Open = not approved, ticked within aliveMs (a dead or never-started pack stops counting), and not planned behind an unapproved dependency. Re-registering a check pack is no new pack.
  if (!old) {
    const packs = await listPacks($, run), l = limitsFor(await readRun($, run)), now = await $.clock.now()
    const open = packs.filter((p) => p.status !== 'approved' && now - Date.parse(p.updatedAt) <= l.aliveMs
      && !(p.status === 'planned' && p.dependsOn.some((d) => packs.find((x) => x.name === d)?.status !== 'approved'))).length
    if (open >= l.maxPack) return { deny: `bloodhound: maxPack ${l.maxPack} reached (${open} open). Wait until one is approved or stops; a new cap from /bloodhound:kennel applies to the next run.` }
  }
  // Made here already: a check pack's HEAD is read below.
  const reports = e.kind === 'build' ? null : await reportCwdProject($, run, String(e.cwd ?? ''))
  const noReports = reports ? await reportWorktree($, run, reports) : null
  if (noReports) return { deny: noReports }
  const headAtStart = e.kind === 'check' ? await worktreeHead($, String(e.cwd ?? '')) : null
  if (e.kind === 'check' && !headAtStart) return { deny: `bloodhound: a check pack needs a git project; could not read HEAD in ${e.cwd}.` }
  // A re-registration is a new brief: messages that belonged to the old one go, or they could contradict it.
  // The pack session has another folder than this one: a relative cwd would point somewhere else there.
  const cwd = e.kind === 'build' ? await absolute($, String(e.cwd)) : e.cwd ?? null
  const fresh = newPack(name, { kind: e.kind, cwd, dependsOn: e.dependsOn ?? [], fields: e.fields ?? [], report: e.kind === 'check' ? report : e.report ?? null, status: 'planned', model: e.model ?? null, verify: e.verify ?? null, ...(e.verifyBy ? { verifyBy: 'alpha' as const } : {}), ...(e.taste ? { taste: 'open' as const } : {}), evidence: e.evidence ?? null, ports: e.ports ?? [], registeredAt: new Date(await $.clock.now()).toISOString(), headAtStart, pupsAtStart: again ? old!.cost?.pups ?? 0 : 0 })
  await writePack($, run, again ? { ...old!, ...fresh, alphaMessage: null, alphaMessages: [], forUser: null, parked: false, status: old!.sessionId ? 'working' : 'planned', sessionId: old!.sessionId, cost: old!.cost } : fresh)
  await remember($, run, fresh)
  await appendLog($, run, `${new Date(await $.clock.now()).toISOString()} pack ${name} ${again ? 're-' : ''}registered (${e.kind})`).catch(() => {})
  return { result: `Pack ${name} ${again ? 're-' : ''}registered.${e.kind === 'build' && !e.verify ? ' It has no tests: no verify command. Say so in the summary.' : ''}` }
}

async function absolute($: Dollar, cwd: string): Promise<string> {
  return isAbs(cwd) ? cwd : `${String(await $.session.cwd()).split(String.fromCharCode(92)).join('/').replace(/\/+$/, '')}/${cwd}`
}
const folderOf = (p: string) => p.split(String.fromCharCode(92)).join('/').replace(/\/(?:\.?\/)+/g, '/').replace(/\/+$/, '').toLowerCase()

// The mod runs `verify` without a permission prompt, and a pack can write its own pack file. So the command and folder
// are kept in this session's state when the alpha registers them, and only those are run.
const REG = { plugin: 'bloodhound', key: 'registered' }
type Reg = { kind: string; verify: string | null; verifyBy: string | null; cwd: string | null }
const regOf = (p: PackFile): Reg => ({ kind: p.kind, verify: p.verify ?? null, verifyBy: p.verifyBy ?? null, cwd: p.cwd })
async function remember($: Dollar, run: string, p: PackFile): Promise<void> {
  await locked('registered', async () => {
    const old = (await $.state.get(REG))?.value
    await $.state.set(REG, { run, packs: { ...(old?.run === run ? old.packs : {}), [p.name]: regOf(p) }, starts: old?.run === run ? old.starts ?? {} : {} })
  })
}
// The commit a build pack started from, kept here too: its own file could name a later one and hide what it did to the tests.
async function rememberStart($: Dollar, run: string, name: string, start: string): Promise<void> {
  await locked('registered', async () => {
    const old = (await $.state.get(REG))?.value, mine = old?.run === run ? old : { run, packs: {} }
    await $.state.set(REG, { ...mine, starts: { ...mine.starts, [name]: mine.starts?.[name] ?? start } }) // the first start counts, also after a restart
  })
}
// null when the pack file still says what was registered. A new alpha (handover) has no memory of it and names the command once.
async function tampered($: Dollar, run: string, p: PackFile, named: unknown, folder?: string): Promise<string | null> {
  const old = (await $.state.get(REG))?.value
  const kept: Reg | undefined = old?.run === run ? old.packs?.[p.name] : undefined
  const now = regOf(p)
  if (kept) {
    if (kept.kind === now.kind && kept.verify === now.verify && kept.verifyBy === now.verifyBy && kept.cwd === now.cwd) return null
    await appendLog($, run, `${new Date(await $.clock.now()).toISOString()} ${p.name}: verify or cwd in the pack file is not what was registered`).catch(() => {})
    return `bloodhound: the pack file of ${p.name} no longer holds the test command and folder you registered (${esc(String(kept.verify))} in ${esc(String(kept.cwd))}); it now says ${esc(String(now.verify))} in ${esc(String(now.cwd))}. Nothing was run. Tell the user.`
  }
  // Nothing vouches for the folder in the pack file now: the one the alpha gives must be the same.
  if (folder !== undefined && folderOf(folder) !== folderOf(p.cwd ?? '')) return `bloodhound: ${p.name} works in ${esc(String(p.cwd))} according to its pack file, not in ${esc(folder)}. Nothing changed; check the brief, and tell the user when the pack file is wrong.`
  // A pack in a build folder that calls itself something else would skip its tests.
  if (p.kind !== 'build' && p.startCommit) return `bloodhound: ${p.name} started as a build pack (it has a start commit) but its pack file says ${esc(String(p.kind))}. Not approved; tell the user.`
  if (p.kind !== 'build' && (!p.cwd || p.cwd.split(/[\\/]/).includes('..') || /\/worktrees\/bh-/.test(folderOf(p.cwd)))) return `bloodhound: ${p.name} has no folder or a build folder (${esc(String(p.cwd))}) but its pack file says ${esc(String(p.kind))}. Not approved; tell the user.`
  if (p.kind === 'build' && !p.verify && folder === undefined && named !== 'none')
    return `bloodhound: you did not register ${p.name} yourself (a handover, or it joined by hand), and its pack file names no test command. Check its brief: is there one? Then the pack file is wrong, tell the user. None there either? Give the verdict again with verify: 'none'.`
  if (!p.verify || named === p.verify) { await remember($, run, p); return null }
  return `bloodhound: you did not register ${p.name} yourself (a handover), so check its test command against the brief first: ${esc(p.verify)} in ${esc(String(p.cwd))}. Right? Then give the verdict again with verify set to exactly that command.`
}

// One suite at a time: two at once slow each other down and can clash on a port. Refused, not queued: waiting here would
// count against the hook's time budget.
let testing: string | null = null
async function modTests($: Dollar, run: string, p: PackFile, commit: string): Promise<{ tests: NonNullable<Verdict['tests']> } | { deny: string }> {
  if (testing) return { deny: `bloodhound: the tests of ${testing} are still running; give this verdict when they are done.` }
  testing = p.name
  try {
    // A deny rule of the user or the organization holds here too; nothing else asks, as the mod runs it.
    const rule = await Promise.resolve().then(() => $.tool.check({ tool: 'Bash', input: { command: p.verify! } })).catch(() => null)
    if (rule?.decision === 'deny') return { deny: `bloodhound: a permission rule refuses ${esc(p.verify!)}. Not run, not approved; ask the user.` }
    const mine = async () => (await dirty($, p.cwd!))?.filter((l) => !p.dirtyAtJoin?.includes(l)) ?? null
    const left = await mine()
    if (!left) return { deny: `bloodhound: git status failed in ${p.cwd}; check it and retry.` }
    if (left.length) return { deny: `bloodhound: ${p.name}'s worktree has uncommitted work, so its tests would not test ${commit.slice(0, 12)}: ${left.slice(0, 5).map((l) => esc(l.trim())).join(', ')}. Reject, or clean it up.` }
    const r = await runVerify($, p.cwd!, p.verify!)
    if ('error' in r) return { deny: `bloodhound: ${esc(p.verify!)} gave no result in ${p.cwd}: ${r.error}. Not approved.${/10 minutes/.test(r.error) ? " Change the command with add_pack (same name, kind and cwd): one that stays under 10 minutes, or verifyBy 'alpha'." : ' If the command itself is wrong, change it with add_pack (same name, kind and cwd).'}` }
    // What the tests themselves wrote would refuse the next try as if the pack had left it.
    const wrote = r.ok ? [] : (await mine()) ?? []
    if (!r.ok) return { deny: `bloodhound: not approved, ${esc(p.verify!)} failed (exit ${r.exitCode}, ${r.seconds} s). Reject with this output:\n${esc(r.tail)}${wrote.length ? `\nThe test run itself changed files; restore them before you try again: ${wrote.slice(0, 5).map((l) => esc(l.trim())).join(', ')}` : ''}` }
    // Minutes went by: what the pack did meanwhile was not tested, or was tested half.
    if ((await readPack($, run, p.name))?.lastProgressAt !== p.lastProgressAt) return { deny: `bloodhound: ${p.name} went on working during its tests, so the result does not count. Wait until it is still, then give the verdict again.` }
    const head = await worktreeHead($, p.cwd!)
    if (head !== commit.toLowerCase()) return { deny: `bloodhound: ${p.name}'s worktree moved to ${head ?? 'an unreadable HEAD'} during the tests. Ask for a new sign-off.` }
    return { tests: { by: 'mod', commit, passed: true, exitCode: 0, seconds: r.seconds, summary: esc(r.tail).split('\n').slice(-8).map((l) => l.trim()).join(' · ').slice(0, 300) } }
  } finally { testing = null }
}

// The tests on the commit a pack starts from, once per commit and command: a suite that is red already would only show at
// the sign-off, hours later. A warning, never a refusal: some packs start red on purpose.
const firstRuns = new Map<string, string>()
export async function firstRun($: Dollar, run: string, p: PackFile, cwd: string): Promise<string> {
  if (!p.verify) return ''
  const cmd = esc(p.verify)
  // As at the verdict: only what this alpha registered runs without a prompt, never what a pack file says now.
  const old = (await $.state.get(REG))?.value, kept: Reg | undefined = old?.run === run ? old.packs?.[p.name] : undefined
  if (!kept) return ` ${cmd} was not tried on the start commit: you did not register this pack yourself (a handover).`
  if (kept.kind !== p.kind || kept.verify !== p.verify || kept.verifyBy !== (p.verifyBy ?? null) || kept.cwd !== p.cwd) return `\nWarning: the pack file of ${p.name} no longer holds the test command and folder you registered. Nothing was run; tell the user.`
  const skip = /^\s*!/.test(p.verify) ? 'it expects a failure' : p.verifyBy === 'alpha' ? 'its tests are yours to run' : testing ? `the tests of ${testing} are running` : null
  if (skip) return ` ${cmd} was not tried on the start commit: ${skip}.`
  const head = await worktreeHead($, cwd), key = `${head} ${p.verify}`
  const known = head && firstRuns.get(key)
  if (known) return known
  testing = p.name
  try {
    const rule = await Promise.resolve().then(() => $.tool.check({ tool: 'Bash', input: { command: p.verify! } })).catch(() => null)
    if (rule?.decision === 'deny') return ` ${cmd} was not tried on the start commit: a permission rule refuses it.`
    const r = await runVerify($, cwd, p.verify)
    const left = (await dirty($, cwd)) ?? []
    const wrote = left.length ? `\nThe test run itself left files in the worktree (${left.slice(0, 5).map((l) => esc(l.trim())).join(', ')}): not the pack's work. Tell it, or git-ignore them.` : ''
    const said = 'error' in r ? `\nWarning: ${cmd} gave no result on the start commit: ${r.error}. The pack cannot be approved with it; put it right with add_pack (same name, kind and cwd).`
      : r.ok ? ` ${cmd} is green on the start commit (${r.seconds} s).`
      : `\nWarning: ${cmd} is already red on the start commit (exit ${r.exitCode}, ${r.seconds} s), or cannot run in a fresh worktree. This pack cannot be approved with it. Unless it is there to repair that: have it repaired first, or give a narrower command.\n${esc(r.tail).split('\n').slice(-10).join('\n')}`
    if (head) firstRuns.set(key, said)
    return said + wrote
  } finally { testing = null }
}

// After the merge: is every approved commit on the base branch, and are the tests green there?
export async function onCheckLanded($: Dollar): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  const rf = await readRun($, run)
  if (!plainBranch(rf?.base) || !rf?.root) return { deny: 'bloodhound: this hunt does not know which branch it started from (no git branch, a name in run.json that is none, or a hunt from before 0.16). Compare the pinned commits by hand.' }
  // run.json is a plain file: tests run only in the project this session is in.
  if (folderOf((await projectRoot($)) ?? '') !== folderOf(rf.root)) return { deny: `bloodhound: run.json names ${esc(rf.root)} as the project, but this session is in another folder. Nothing was run; tell the user.` }
  if (testing) return { deny: `bloodhound: the tests of ${testing} are still running; try again when they are done.` }
  const builds = approvedBuilds(await listPacks($, run))
  if (!builds.length) return { result: 'No approved build packs: nothing to land.' }
  const words = await landedWords($, rf, builds)
  const on = await worktreeBranch($, rf.root).catch(() => null)
  const all = await dirty($, rf.root)
  // Loose new files are common in a user's own folder and rarely touch the tests: named, not refused.
  const left = all?.filter((l) => !l.startsWith('??')), loose = all && left ? all.length - left.length : 0
  const cannot = on !== rf.base ? `the project is on ${on ? esc(on) : 'no branch'}, not on ${rf.base}` : !left ? 'git status failed' : left.length ? `uncommitted work in the project (${left.slice(0, 3).map((l) => esc(l.trim())).join(', ')})` : null
  const kept = (await $.state.get(REG))?.value
  const ran = new Map<string, string>() // one run per command: it tests the merged whole, not one pack
  const output: string[] = []
  testing = 'the landing check'
  try {
    for (const p of builds.filter((x) => words[x.name] === LANDED)) {
      const mine: Reg | undefined = kept?.run === run ? kept.packs?.[p.name] : undefined
      const not = !p.verify ? 'it has no tests' : /^\s*!/.test(p.verify) ? 'its command expects a failure, which the merged fix ends' : p.verifyBy === 'alpha' ? 'its tests are yours to run' : cannot
        ?? (mine?.verify !== p.verify ? 'you did not register its test command; run it yourself' : null)
      if (not) { words[p.name] = `${LANDED}, not tested: ${not}`; continue }
      if (!ran.has(p.verify!)) {
        const rule = await Promise.resolve().then(() => $.tool.check({ tool: 'Bash', input: { command: p.verify! } })).catch(() => null)
        const r = rule?.decision === 'deny' ? { error: 'a permission rule refuses the command' } : await runVerify($, rf.root, p.verify!)
        ran.set(p.verify!, 'error' in r ? `not tested: ${r.error}` : `tests ${r.ok ? 'green' : 'red'}${loose ? ` (with ${loose} untracked file${loose === 1 ? '' : 's'} in the folder)` : ''}`)
        if (!('error' in r) && !r.ok) output.push(`${esc(p.verify!)} failed on ${rf.base} (exit ${r.exitCode}, ${r.seconds} s):\n${esc(r.tail)}`)
      }
      words[p.name] = `${LANDED}, ${ran.get(p.verify!)}`
    }
  } finally { testing = null }
  await modifyJson<RunFile>($, `${await runDir($, run)}/run.json`, (x) => x && { ...x, landed: words })
  const lines = Object.entries(words).map(([n, w]) => `- ${n}: ${w}`)
  await appendLog($, run, `${new Date(await $.clock.now()).toISOString()} landing check on ${rf.base}: ${Object.entries(words).map(([n, w]) => `${n} ${w}`).join('; ')}`).catch(() => {})
  return { result: [`Landing check on ${rf.base}:`, ...lines, ...output].join('\n') }
}

export async function onNeedsUser($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  const p = await readPack($, run, String(e.pack ?? ''))
  if (!p) return { deny: `bloodhound: no pack ${e.pack}.` }
  if (e.answered === true) {
    await modifyPack($, run, p.name, (x) => ({ ...x, forUser: null, parked: false }))
    return { result: `The question of ${p.name} is gone from NEEDS YOU.` }
  }
  // Without a session nothing could answer it later.
  if (!p.sessionId) return { deny: `bloodhound: ${p.name} has not started yet; ask the user yourself.` }
  const question = String(e.question ?? '').trim()
  if (!question) return { deny: 'bloodhound: give the question as the user should read it.' }
  await modifyPack($, run, p.name, (x) => ({ ...x, forUser: question, parked: false }))
  await appendLog($, run, `${new Date(await $.clock.now()).toISOString()} question of ${p.name} passed on to the user`).catch(() => {})
  return { result: `${p.name} is under NEEDS YOU until you answer it with tell_pack or a verdict. Send one PushNotification.` }
}

export async function onSetAway($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  if (typeof e.away !== 'boolean') return { deny: 'bloodhound: away is true or false.' }
  await modifyJson<RunFile>($, `${await runDir($, run)}/run.json`, (x) => x && { ...x, away: e.away })
  await appendLog($, run, `${new Date(await $.clock.now()).toISOString()} user decision: ${e.away ? 'away' : 'back'}`).catch(() => {})
  return { result: e.away ? 'The user is away: you may judge a look yourself (by alpha), with the reason and the screen in report.md.' : 'The user is back: a look waits for their answer.' }
}

// The only way a pack gets approved or rejected: the verdict file, then the pack's status.
export async function onVerdict($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  const p = await readPack($, run, String(e.pack ?? ''))
  if (!p) return { deny: `bloodhound: no pack ${e.pack}.` }
  const piece: string | null = e.piece ?? null
  const whole = !piece
  // A whole verdict is the sign-off decision: only after the pack signed off (checkpoint verdicts are for pieces).
  if (whole && p.status !== 'review') return { deny: `bloodhound: ${p.name} has not signed off yet.` }
  if (piece !== null && piece !== 'taste') return { deny: "bloodhound: a checkpoint needs no verdict; the only piece you judge is 'taste'." }
  if (piece) {
    if (p.taste !== 'asked') return { deny: `bloodhound: ${p.name} has no screen waiting for a taste verdict.` }
    if (e.by !== 'user' && e.by !== 'alpha') return { deny: "bloodhound: say whose verdict it is: by 'user' (they saw the screen and answered) or 'alpha' (only while the user is away)." }
    // A no from the alpha is for a screen that shows no look (blank, broken); a yes in the user's name needs them away.
    if (e.by === 'alpha' && e.approved && !(await readRun($, run))?.away) return { deny: 'bloodhound: the user is not away: show them the screen and wait for their answer. Did they say they are leaving? Then set_away first.' }
    if (!String(e.notes ?? '').trim()) return { deny: e.by === 'user' ? 'bloodhound: put what the user said in notes.' : 'bloodhound: put your reason in notes, and in report.md with the screen.' }
  }
  // A build pack's approval pins the commit it signed off with `done`: the alpha names it in full, another one is refused.
  const commit: string | null = e.commit == null ? null : String(e.commit)
  if (commit !== null && !isFullHash(commit)) return { deny: BAD_COMMIT }
  // A rejection belongs to a commit too: messages cross, and the pack may have signed off another one meanwhile.
  if (whole && p.kind === 'build') {
    if (commit === null) return { deny: `bloodhound: give the commit you reviewed (${p.signedCommit ?? 'none signed'}) in full.` }
    if (p.signedCommit && commit.toLowerCase() !== p.signedCommit.toLowerCase()) return { deny: `bloodhound: ${p.name} signed off commit ${p.signedCommit}, not ${commit}. ${e.approved ? 'Approve that commit or reject.' : 'Review that commit, then give your verdict on it.'}` }
  }
  if (whole && e.approved && p.kind === 'build') {
    // The pack may have committed since it signed off (its new commit would be approved unseen): the worktree must still be on the reviewed commit.
    if (!p.cwd) return { deny: `bloodhound: ${p.name} has no working folder to check; ask it to rejoin or reject.` }
    const head = await worktreeHead($, p.cwd)
    if (!head) return { deny: `bloodhound: could not read ${p.name}'s worktree HEAD; check it and retry.` }
    if (head !== commit!.toLowerCase()) return { deny: `bloodhound: ${p.name}'s worktree HEAD is ${head}, not ${commit}. Review the current head or ask for a new sign-off.` }
  }
  if (whole && e.approved) {
    const no = await tampered($, run, p, e.verify)
    if (no) return { deny: no }
  }
  // Before the tests: a green run of loosened tests proves nothing, and asking afterwards would run them twice.
  let loose: Verdict['loosened'] = null, uncompared = '', compared: Verdict['compared'] = false
  if (whole && e.approved && p.kind === 'build') {
    const reg = (await $.state.get(REG))?.value
    const mine: string | null = (reg?.run === run ? reg.starts?.[p.name] : null) ?? null, start = mine ?? p.startCommit ?? null
    const found = start && isFullHash(start) && p.cwd ? await loosened($, p.cwd, start, commit!, p.verify ?? '') : null
    compared = found ? (mine ? 'registered' : 'pack file') : false
    if (!found) uncompared = ' Its tests were not compared with the start commit: look yourself whether one was removed or skipped.'
    else if (!mine) uncompared = ` Its tests were compared with ${start!.slice(0, 12)}, the start commit in its own pack file (you did not start it yourself): check that this is where the pack began.`
    if (found?.length) {
      const answer = String(e.loosened ?? '').trim()
      const list = found.map((l) => `- ${esc(l).split('\n').join(' ')}`)
      if (!answer) return { deny: `bloodhound: not approved yet, and the tests were not run. ${p.name} changed what judges its work:\n${list.join('\n')}\nLook at each one in the diff. Right? Give the verdict again with loosened: why each one is fine. Not right? Reject.` }
      loose = { found, answer }
    }
  }
  // A verify pack is approved only when the mod's own run of the tests on the approved commit is green. Only a pack registered
  // with verifyBy 'alpha' (a suite the mod cannot wait for) rests on the alpha's word.
  const t = e.tests
  let tests: Verdict['tests'] = p.verifyBy === 'alpha' && t && typeof t === 'object' ? { by: 'alpha', commit: typeof t.commit === 'string' ? t.commit : '', passed: t.passed === true, summary: String(t.summary ?? '') } : null
  if (whole && e.approved && p.verify && p.verifyBy !== 'alpha') {
    const r = await modTests($, run, p, commit!)
    if ('deny' in r) return r
    tests = r.tests
  } else if (whole && e.approved && p.verify) {
    if (!tests) return { deny: `bloodhound: give tests: run ${p.verify} yourself on ${commit ?? p.signedCommit} and pass { commit, passed, summary }.` }
    if (!tests.passed) return { deny: 'bloodhound: your tests did not pass; reject instead.' }
    if (!isFullHash(tests.commit) || !commit || tests.commit.toLowerCase() !== commit.toLowerCase()) return { deny: 'bloodhound: tests.commit is not the commit you approve.' }
  }
  const prev = await readVerdict($, run, p.name)
  // The verdict file keeps the count too: a stale pack write may have lost it.
  const rejections = Math.max(p.rejections, prev?.rejections ?? 0) + (whole && !e.approved ? 1 : 0)
  const round = (prev?.round ?? 0) + (whole ? 1 : 0) // a look is no round of the review
  // round and rejections are in the file so they can be restored from it.
  const v = { pack: p.name, approved: !!e.approved, notes: String(e.notes ?? ''), commit, piece, at: new Date(await $.clock.now()).toISOString(), round, rejections,
    // Every rejection stays readable after the approval overwrites the notes: the lessons at the end of a hunt come from it.
    rejected: [...(prev?.rejected ?? []), ...(e.approved ? [] : [{ round, commit, piece, notes: String(e.notes ?? '') }])], ...(tests ? { tests } : {}), ...(loose ? { loosened: loose } : {}), ...(whole && e.approved && p.kind === 'build' ? { compared } : {}) }
  // shortcut: a re-read just before writing narrows, not closes, the race with a new sign-off; the fs API has no lock.
  const now = whole ? await readPack($, run, p.name) : p
  if (whole && (now?.status !== 'review' || now?.signedCommit !== p.signedCommit)) return { deny: `bloodhound: ${p.name} changed during your review (new commit or sign-off). Review it again.` }
  await writeVerdict($, run, v)
  // Locked re-read: the pack wrote its own progress meanwhile; only the verdict's fields are set.
  await modifyPack($, run, p.name, (cur) => ({ ...cur, lastFromAlpha: v.notes, rejections, ...(cur.parked ? {} : { forUser: null }),
    // A later verdict overwrites the notes: a rejected piece also stays with the messages until the pack has seen it.
    ...(piece && !v.approved ? { alphaMessages: [...(cur.alphaMessages ?? []), { at: v.at, text: `The look was rejected: ${v.notes}` }].slice(-MAX_MESSAGES) } : {}), ...(whole ? { status: v.approved ? 'approved' : 'rejected', ...(v.approved ? { pinned: v.commit } : {}) } : { taste: v.approved ? 'approved' as const : 'open' as const, question: null, ...(cur.status === 'handover' ? {} : { status: 'working' as const }) }) }))
  const word = v.approved ? 'approved' : 'rejected'
  if (piece) await appendLog($, run, `${v.at} ${e.by === 'user' ? 'user decision' : 'decided by the alpha'}: the look of ${p.name} ${word}: ${esc(v.notes).split('\n').join(' ').slice(0, 300)}`).catch(() => {})
  const where = piece ? ` piece ${esc(piece).split('\n').join(' ').slice(0, 120)}` : ''
  await appendLog($, run, `${v.at} verdict ${p.name}: ${word}${whole ? ` (round ${v.round})` : where}`).catch(() => {})
  const head = whole ? `[bloodhound] verdict: ${word}` : `[bloodhound] taste verdict: ${word}`
  if (p.sessionId) await $.session.send({ to: { sessionId: p.sessionId }, text: `${head}\n${esc(v.notes)}` }).catch(() => {})
  const max = limitsFor(await readRun($, run)).maxRejections
  const limit = p.kind === 'build' ? max : Math.min(max, 2)
  const escalate = whole && !v.approved && rejections >= limit ? `\n[bloodhound] ${p.name} rejected ${rejections} times: ask the user instead of another round.` : ''
  // An approved pack is finished: its background session (with its MCP servers and dev servers) is stopped,
  // or six idle packs slow the machine down (run 20261218-0605). The conversation stays: `claude attach <id>`.
  let stopped = ''
  if (whole && v.approved && p.sessionId) {
    const ok = await stopSession($, p.sessionId).catch(() => false)
    await appendLog($, run, `${v.at} ${p.name} session ${ok ? 'stopped' : 'not stopped'}`).catch(() => {})
    stopped = ok ? ` Its session ${p.sessionId.slice(0, 8)} is stopped (claude attach ${p.sessionId.slice(0, 8)} opens it again).`
      : ` Its session is not a background one or did not stop: in a terminal it closes itself within a minute, else run claude stop ${p.sessionId.slice(0, 8)}.`
  }
  if (whole && v.approved && p.ports?.length) {
    // The later of the pack's registration and the run's start: a pack file with an old time cannot widen the window.
    const since = new Date(Math.max(Date.parse(p.registeredAt ?? '') || 0, Date.parse((await readRun($, run))?.createdAt ?? '') || 0, Date.parse(v.at) - 86_400_000)).toISOString()
    const lines = await stopPorts($, p.ports, since).catch(() => [] as string[])
    if (lines.length) {
      await appendLog($, run, `${v.at} ${p.name} ${lines.join('; ')}`).catch(() => {})
      stopped += ` Dev servers: ${lines.join('; ')}.`
    }
  }
  return { result: `Verdict ${v.approved ? 'approved' : 'rejected'}${piece ? ` for ${piece}` : ''} recorded for ${p.name}.${whole && v.approved && p.kind === 'build' && !p.verify ? ' It had no tests: say so in the summary.' : ''}${uncompared}${stopped}${escalate}` }
}

// Any session can send a peer message with the mod's prefix, so the text goes into the pack file (shown by compose) and only a content-free wake-up is sent.
const MAX_MESSAGES = 10
export async function onTellPack($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  const p = await readPack($, run, String(e.pack ?? ''))
  if (!p?.sessionId) return { deny: `bloodhound: pack ${e.pack} has no session to tell.` }
  const at = new Date(await $.clock.now()).toISOString(), text = String(e.text ?? '')
  // Own fields: a later verdict must not overwrite them. A list, so a second message never drops the first (run 20261218-0605).
  await modifyPack($, run, p.name, (x) => ({ ...x, ...(e.keepQuestion === true && x.forUser ? { parked: true } : { forUser: null, parked: false }), alphaMessage: text, alphaMessages: [...(x.alphaMessages ?? []), { at, text }].slice(-MAX_MESSAGES) }))
  await appendLog($, run, `${at} message to ${p.name}`).catch(() => {})
  await $.session.send({ to: { sessionId: p.sessionId }, text: `[bloodhound] the alpha left you a message (${at}): read alphaMessages in ${await runDir($, run)}/pack/${p.name}.json (also in your rules from your next turn).` })
  return { result: `Sent to ${p.name}.` }
}

// null for every hunt that is not an unleash.
async function stintNow($: Dollar, run: string, a: AlphaFile | null) {
  const u = readUnleash((await readRun($, run))?.unleash)
  return u && settle(a?.stint, u)
}

// The user's answer to the clock of an unleash hunt.
export async function onGoOn($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  const u = readUnleash((await readRun($, run))?.unleash)
  if (!u) return { deny: 'bloodhound: only an unleash hunt has a clock.' }
  if (typeof e.go !== 'boolean') return { deny: "bloodhound: go is true or false: the user's own answer." }
  if (e.weekCap != null && !isCap(e.weekCap)) return { deny: 'bloodhound: weekCap is a percentage from 1 to 95.' }
  const a = await readAlpha($, run), s = settle(a?.stint, u)
  // After the reset the last figure is still that of the old week.
  const cap = e.weekCap ?? u.weekCap, last = a?.usage.week ?? null, week = last === s.oldWeek ? null : last
  if (e.go && week !== null && week >= cap) return { deny: `bloodhound: ${week}% of the week is used and ${cap}% was agreed: it would stop again at once. Ask the user for a higher weekCap (at most 95), or wait for the reset.` }
  const at = new Date(await $.clock.now()).toISOString()
  await modifyJson<RunFile>($, `${await runDir($, run)}/run.json`, (x) => x && { ...x, unleash: { ...u, weekCap: cap, ...(e.go && e.unlimited === true ? { hours: null } : {}), answer: { at, go: e.go } } })
  await appendLog($, run, `${at} user decision: ${e.go ? `go on${e.unlimited === true ? ', no limit in time' : ''}${cap !== u.weekCap ? `, up to ${cap}% of the week` : ''}` : 'do not go on: finish and deliver'}`).catch(() => {})
  return { result: e.go ? `The hunt goes on${e.unlimited === true || u.hours === null ? ', without a limit in time' : `: the next question comes after ${u.hours} hours of work`}. You may start new packs.` : 'No new packs start. Let running packs finish, deliver what is there, then stop_run.' }
}
const isCap = (v: unknown): v is number => typeof v === 'number' && v >= 1 && v <= 95

export async function startPack($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  const run = await currentAlphaRun($)
  if (typeof run !== 'string') return run
  const l = limitsFor(await readRun($, run))
  // A fresh session for a pack that handed over is no new pack: it may start below the pause, never during one.
  const handover = (await readPack($, run, String(e.pack ?? '')).catch(() => null))?.status === 'handover'
  const why = async (): Promise<string | null> => {
    const a = await readAlpha($, run)
    const act = usageAction(a?.usage.fiveHour ?? null, a?.usage.week ?? null, l)
    if (a?.paused || act === 'pause') return 'bloodhound: the hunt is paused at the usage limit: start no pack.'
    if (!handover && act !== 'ok') return `bloodhound: usage is at ${l.noNewAt}% or more: start no new packs.`
    const hold = handover ? null : stintHolds(await stintNow($, run, a))
    return hold && `bloodhound: no new pack now: ${hold}`
  }
  const no = await why()
  if (no) return { deny: no }
  return onStartPack($, run, e, async (p, cwd, start) => {
    if (start) await rememberStart($, run, p.name, start)
    const note = await firstRun($, run, p, cwd)
    // The tests may have taken minutes: a pause or the clock can have come in between.
    return { note, deny: (await why()) ?? undefined }
  })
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
  on('tool.call', { tool: START_PACK }, ($, e) => startPack($, e)).catch(() => ({ deny: 'bloodhound: start_pack failed; start the pack by hand (see the alpha skill).' }))
  on('tool.call', { tool: VERDICT }, ($, e) => onVerdict($, e)).catch(() => ({ deny: 'bloodhound: verdict failed.' }))
  on('tool.call', { tool: 'mcp__bloodhound__go_on' }, ($, e) => onGoOn($, e)).catch(() => ({ deny: 'bloodhound: go_on failed.' }))
  on('tool.call', { tool: 'mcp__bloodhound__set_away' }, ($, e) => onSetAway($, e)).catch(() => ({ deny: 'bloodhound: set_away failed.' }))
  on('tool.call', { tool: 'mcp__bloodhound__check_landed' }, ($) => onCheckLanded($)).catch(() => ({ deny: 'bloodhound: check_landed failed.' }))
  on('tool.call', { tool: 'mcp__bloodhound__needs_user' }, ($, e) => onNeedsUser($, e)).catch(() => ({ deny: 'bloodhound: needs_user failed.' }))
  on('tool.call', { tool: TELL }, ($, e) => onTellPack($, e)).catch(() => ({ deny: 'bloodhound: tell_pack failed.' }))
  on('tool.call', { tool: 'Bash' }, ($, e, next) => onGuard($, e, next)).catch(($, e, next) => next(e))
  on('tool.call', { tool: 'PowerShell' }, ($, e, next) => onGuard($, e, next)).catch(($, e, next) => next(e))
  on('tool.call', { tool: 'mcp__bloodhound__handover_alpha' }, async ($, e) => { const run = await currentAlphaRun($); return typeof run === 'string' ? onHandoverAlpha($, run, e) : run }).catch(() => ({ deny: 'bloodhound: handover_alpha failed; hand over by hand (see the alpha skill).' }))
}
