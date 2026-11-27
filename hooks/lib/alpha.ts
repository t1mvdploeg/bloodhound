import type { Register } from 'claude-code'
import { LIMITS } from './types'
import type { AlphaFile } from './types'
import { alphaAlive, needsHandover, summaryLine, usageAction } from './rules'
import { appendLog, currentRun, listPacks, readAlpha, readRun, runDir, setCurrentRun, writeAlpha, writeJson } from './runs'
import { getRole, setRole } from './role'
import { openPanes } from './panes'
import { stop } from './commands'

type On = Parameters<Register>[0]
// Loose on purpose (like pack.ts): the functions are tested with an in-memory `$`.
type Dollar = any

export const START = 'mcp__watchdog__start_run'
export const RESUME = 'mcp__watchdog__resume_run'
const RESUME_GRACE_MS = 120_000
const EMPTY = { contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null }

// null unless this session is the alpha of a run.
async function alphaRun($: Dollar): Promise<string | null> {
  const r = await getRole($)
  return r.role === 'alpha' ? r.run : null
}

// Notices go through the model (the alpha skill decides); a failed submit must not break the tick.
async function wake($: Dollar, text: string): Promise<void> {
  await $.prompt.submit({ text }).catch(() => {})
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
  const isFresh = (at: number) => at <= now + 5_000 && now - at <= LIMITS.aliveMs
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
  const act = usageAction(five, week)
  const peak = Math.max(five ?? 0, week ?? 0)
  const notices: string[] = []

  if (act === 'pause' && !a.paused) {
    // Resume at the reset of the window that caused the pause.
    const byWeek = (week ?? 0) >= LIMITS.pauseWeekAt
    const until = byWeek ? weekReset : fiveReset
    next.paused = { until, reason: `usage at ${peak}%`, by: byWeek ? 'week' : 'five' }
    await appendLog($, run, `${new Date(now).toISOString()} paused: usage at ${peak}%`)
    notices.push(`[watchdog] usage at ${peak}%: run paused until ${until ?? 'unknown'}. Ping the user once.`)
  } else if (a.paused && ((a.paused.until && now > Date.parse(a.paused.until) + RESUME_GRACE_MS) ||
    (act !== 'pause' && (a.paused.by === 'week' ? week !== null && week < LIMITS.pauseWeekAt : five !== null && five < LIMITS.noNewAt)))) {
    next.paused = null
    await appendLog($, run, `${new Date(now).toISOString()} resumed`)
    for (const p of packs.filter((p) => p.sessionId && (p.status === 'paused' || p.status === 'working')))
      await $.session.send({ to: { sessionId: p.sessionId }, text: '[watchdog] resume: the usage limit has reset. Continue your brief.' }).catch(() => {})
    notices.push('[watchdog] run resumed. Ping the user once.')
  } else if (!a.paused && act === 'ok') {
    // Packs that paused themselves while no alpha was alive: nobody else would wake them.
    for (const p of packs.filter((p) => p.sessionId && p.status === 'paused'))
      await $.session.send({ to: { sessionId: p.sessionId }, text: '[watchdog] resume: the usage limit has reset. Continue your brief.' }).catch(() => {})
  }

  if (act === 'no-new') {
    if (!n.noNew) { n.noNew = true; notices.push(`[watchdog] usage at ${five}%: start no new packs.`) }
  } else if (act === 'ok') n.noNew = false

  if (needsHandover(ctx)) {
    if (!n.handover) { n.handover = true; notices.push(`[watchdog] your context is at ${ctx}%. Write the handover and start a fresh alpha (see the alpha skill).`) }
  } else n.handover = false

  const stuck = packs.filter((p) => p.status === 'stuck').map((p) => p.name)
  for (const s of stuck.filter((s) => !(n.stuck ?? []).includes(s))) notices.push(`[watchdog] ${s} is stuck and needs a decision.`)
  n.stuck = stuck // a pack that recovers drops out, so getting stuck again is reported again

  await writeAlpha($, run, next) // flags first: a crash in a notice must not repeat it
  for (const t of notices) await wake($, t)
}

let timer: { cancel: () => void } | null = null
function stopTimer(): void { timer?.cancel(); timer = null }
function startTimer($: Dollar): void {
  timer?.cancel()
  timer = $.clock.every(30_000, () => { void tick($).catch(() => {}) })
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '') || 'run'

const PACK_DENY = { deny: 'watchdog: a pack session cannot become the alpha.' }

export async function onStart($: Dollar, e: any): Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }> {
  if ((await getRole($)).role === 'pack') return PACK_DENY
  const cur = await currentRun($)
  if (cur) return { result: `A run is active: ${cur}. Use resume_run.` }
  const now = await $.clock.now()
  const iso = new Date(now).toISOString()
  const goal = String(e.goal ?? '')
  const id = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 13)}${iso.slice(14, 16)}-${slug(goal)}` // minute in the id: the same goal later is a new run folder
  const dir = await runDir($, id)
  await writeJson($, `${dir}/run.json`, { id, goal, createdAt: iso, mandate: String(e.mandate ?? ''), decisions: e.decisions ?? [], criteria: e.criteria ?? [] })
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
  if (!id || !(await readRun($, id).catch(() => null))) return { deny: `watchdog: no run ${id}.` }
  const cur = await currentRun($)
  if (cur && cur !== id) {
    const ca = await readAlpha($, cur).catch(() => null)
    if (ca && alphaAlive(ca.heartbeat, await $.clock.now())) return { deny: `watchdog: run ${cur} is active.` }
  }
  const a = await readAlpha($, id)
  // A live alpha is only taken over by itself or during a handover.
  if (a && alphaAlive(a.heartbeat, await $.clock.now()) && a.sessionName !== (await $.session.id()) && !a.notified?.handover) {
    const handedOver = await $.fs.read(`${await runDir($, id)}/handover.md`).then(() => true, () => false)
    if (!handedOver) return { deny: `watchdog: the alpha of run ${id} is still active.` }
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
  await $.tool.register({ name: 'start_run', description: 'Start a watchdog run and become its alpha session.', inputSchema: { type: 'object', properties: { goal: { type: 'string' }, mandate: { type: 'string' }, criteria: { type: 'array', items: { type: 'string' } }, decisions: { type: 'array', items: { type: 'string' } } }, required: ['goal', 'mandate', 'criteria', 'decisions'] }, isDeferred: false })
  await $.tool.register({ name: 'resume_run', description: 'Resume an existing watchdog run as its alpha session.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, isDeferred: false })
  await $.tool.register({ name: 'stop_run', description: 'End the active watchdog run and release its packs (alpha only, or any session when the alpha is gone).', inputSchema: { type: 'object', properties: {} }, isDeferred: false })
  if (await alphaRun($)) { startTimer($); void tick($).catch(() => {}) }
}

export const STOP = 'mcp__watchdog__stop_run'

export async function onStopRun($: Dollar): Promise<{ result: string }> {
  const r = await stop($)
  stopTimer()
  return { result: r.text }
}

export function registerAlpha(on: On): void {
  on('tool.call', { tool: STOP }, ($) => onStopRun($)).catch(() => ({ deny: 'watchdog: stop_run failed.' }))
  on('tool.call', { tool: START }, ($, e) => onStart($, e)).catch(() => ({ deny: 'watchdog: start_run failed.' }))
  on('tool.call', { tool: RESUME }, ($, e) => onResume($, e)).catch(() => ({ deny: 'watchdog: resume_run failed.' }))
}
