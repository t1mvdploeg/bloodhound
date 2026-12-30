// The work clock of an unleash hunt: it asks every 8 hours of work whether to go on, and stops at the user's share of the
// week. Pure, and kept in alpha.json, so a handover or a pause changes nothing about it.
export interface Unleash { hours: number | null; weekCap: number; waitMin?: number; answer?: { at: string; go: boolean } } // hours null: no limit in time; waitMin: how long an unanswered question holds, 60; answer: the user's last answer (go_on)
export interface Stint { workedMs: number; fromMs: number; askedAtMs: number | null; ended: 'user' | 'week' | null; weekAsked?: boolean; answered?: string; weekUntil?: string | null; oldWeek?: number | null } // weekUntil: when the used week resets; oldWeek: the figure of that week, which stays until a new request
export const FRESH: Stint = { workedMs: 0, fromMs: 0, askedAtMs: null, ended: null }

const HOUR = 3_600_000
const waitMs = (u: Unleash) => (typeof u.waitMin === 'number' && u.waitMin > 0 ? u.waitMin : 60) * 60_000
export const hoursOf = (ms: number) => String(Math.round(ms / (HOUR / 10)) / 10)
const CALL = 'go_on({ go: true }), go_on({ go: true, unlimited: true }) or go_on({ go: false })'

// `deltaMs`: since the last heartbeat. A gap longer than `maxDelta` was no work: the alpha was gone or the computer slept.
export function stintStep(s: Stint, now: { deltaMs: number; paused: boolean; week: number | null; at: number; weekResetsAt: string | null }, u: Unleash, maxDelta: number): { next: Stint; notices: string[]; log: string[] } {
  const next = { ...s }, notices: string[] = [], log: string[] = []
  const say = (text: string, line: string) => { notices.push(`[bloodhound] ${text}`); log.push(line) }
  if (!now.paused && now.deltaMs > 0 && now.deltaMs <= maxDelta) next.workedMs += now.deltaMs
  if (now.week !== null && now.week !== next.oldWeek) next.oldWeek = null
  const week = now.week === next.oldWeek ? null : now.week
  if (!next.ended && week !== null && week >= u.weekCap) {
    next.ended = 'week'; next.askedAtMs = null; next.weekAsked = false; next.weekUntil = now.weekResetsAt
    say(`the weekly share is used (${week}%, agreed: ${u.weekCap}%). Start no new leads: let running packs finish, then deliver what is there and name the open leads. Do not stop the hunt.`, `unleash: weekly share used (${week}%)`)
  } else if (next.ended === 'week' && !next.weekAsked && ((next.weekUntil && now.at > Date.parse(next.weekUntil) + 60_000) || (week !== null && week < u.weekCap / 2))) {
    // By the clock: a hunt that waits sends no request, so its figure stays that of the old week. Without a reset time: far
    // below the share, which only a new week does (a few points lower is an older reading). No answer is no here, or an unanswered hunt would take its share every week.
    next.weekAsked = true
    if (now.week !== null && now.week >= u.weekCap / 2) next.oldWeek = now.week
    say(`the weekly limit has reset. Ask the user once whether to go on (one PushNotification); without an answer nothing starts. Then ${CALL}.`, 'unleash: the weekly limit has reset, the user is asked')
  }
  if (next.ended || u.hours === null) return { next, notices, log }
  if (next.askedAtMs === null) {
    if (next.workedMs - next.fromMs >= u.hours * HOUR) {
      next.askedAtMs = next.workedMs
      say(`${u.hours} hours of work are up. Ask the user whether to go on (one PushNotification): what was found, how many leads are open, what comes next. No new pack starts until the answer, or an hour of work without one. Then ${CALL}.`, `unleash: ${hoursOf(next.workedMs)} hours worked, the user is asked`)
    }
  } else if (next.workedMs - next.askedAtMs >= waitMs(u)) {
    next.fromMs = next.workedMs; next.askedAtMs = null
    say('no answer after an hour of work: the hunt goes on, as agreed. You may start new packs again.', 'unleash: no answer, goes on by itself')
  }
  return { next, notices, log }
}

// Why no new pack may start now, or null.
export function stintHolds(s: Stint | null | undefined): string | null {
  if (s?.ended) return s.ended === 'user' ? 'the user said not to go on: deliver what is there.' : 'the weekly share of this hunt is used: deliver what is there; only go_on, with the user\'s yes, opens it again.'
  return s && s.askedAtMs !== null ? 'the user is asked whether to go on: wait for the answer (go_on), or an hour of work without one.' : null
}

// go_on writes the answer in run.json and not here: the tick writes alpha.json as a whole and could undo it. Every reader
// settles it first, so it holds at once.
export function settle(s: Stint | null | undefined, u: Unleash): Stint {
  const now = s ?? FRESH
  return u.answer && u.answer.at !== now.answered ? { ...goOn(now, u.answer.go), answered: u.answer.at } : now
}

function goOn(s: Stint, go: boolean): Stint {
  return go ? { ...s, fromMs: s.workedMs, askedAtMs: null, ended: null, weekAsked: false } : { ...s, askedAtMs: null, ended: 'user' }
}

// A bad value would switch the clock off, so it is refused at the start and read strictly afterwards.
export function readUnleash(raw: unknown): Unleash | null {
  const r = raw as any
  if (!r || typeof r !== 'object') return null
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
  return { hours: r.hours === null ? null : num(r.hours) ? r.hours : 8, weekCap: num(r.weekCap) && r.weekCap <= 95 ? r.weekCap : 70, ...(num(r.waitMin) ? { waitMin: r.waitMin } : {}), ...(typeof r.answer?.at === 'string' && typeof r.answer.go === 'boolean' ? { answer: { at: r.answer.at, go: r.answer.go } } : {}) }
}

export const workedLine = (s: Stint, u: Unleash) => (s.ended ? `${hoursOf(s.workedMs)} h, ${s.ended === 'week' ? 'weekly share used' : 'finishing'}` : u.hours === null ? `${hoursOf(s.workedMs)} h, no limit` : `${hoursOf(s.workedMs - s.fromMs)} of ${u.hours} h${s.askedAtMs !== null ? ' · go on?' : ''}`)
