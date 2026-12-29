import { LIMITS, MODELS } from './types'
import type { AlphaFile, Limits, Models, PackFile, RunFile, Verdict } from './types'

// Loose on purpose: every function only needs fs and env of the engine's `$`.
type Dollar = {
  fs: { read: (p: string) => Promise<string>; write: (p: string, t: string) => Promise<void>; list: (p?: string) => Promise<{ name: string }[]>; stat?: (p: string) => Promise<{ kind: string; size: number; isLink?: boolean }>; exists?: (p: string) => Promise<boolean> }
  env: { get: (n: string) => Promise<string | undefined> }
}

export async function root($: Dollar): Promise<string> {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? '.'
  return `${home.split(String.fromCharCode(92)).join('/')}/.claude/bloodhound`
}
// Run ids and pack names end up in file paths: letters, digits, `_` and `-` only (no `..`, no separators).
const SAFE = /^[A-Za-z0-9_-]{1,40}$/
export function safeId(v: string, what = 'id'): string {
  if (!SAFE.test(v)) throw new Error(`bloodhound: invalid ${what}`)
  return v
}
// A folder that is safe to print inside a double-quoted shell command: no quotes, `$`, backtick or control characters.
export const SAFE_CWD = /^[A-Za-z0-9_.:\/\\ -]+$/
export const slug = (s: string, max: number) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '')
export async function runDir($: Dollar, id: string) { return `${await root($)}/runs/${safeId(id, 'run id')}` }

export async function currentRun($: Dollar): Promise<string | null> {
  const t = await $.fs.read(`${await root($)}/current`).catch(() => '')
  return t.trim() || null
}
export async function setCurrentRun($: Dollar, id: string | null): Promise<void> {
  await $.fs.write(`${await root($)}/current`, id ?? '')
}

export async function readJson<T>($: Dollar, path: string): Promise<T | null> {
  const parse = async (p: string) => JSON.parse(await $.fs.read(p)) as T
  // backup against a torn write; the fs API has no rename
  try { return await parse(path) } catch { return parse(`${path}.tmp`).catch(() => null) }
}
// One file at a time in this process: two overlapping writes (a slow tick and a tool call) cut a file short (run 20261218-0605).
const queues = new Map<string, Promise<unknown>>()
export function locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const r = (queues.get(key) ?? Promise.resolve()).then(fn, fn)
  const tail = r.catch(() => {})
  queues.set(key, tail)
  void tail.then(() => { if (queues.get(key) === tail) queues.delete(key) })
  return r
}
// shortcut: $.fs has no rename, so this writes tmp and then the target (not atomic); upgrade when the engine adds rename.
// The read-back catches a write that was cut short; only a file that no longer parses is written again, so a newer
// valid write of another process is never overwritten with this one. The lock covers this process only.
export async function writeJson($: Dollar, path: string, value: unknown): Promise<void> {
  const text = JSON.stringify(value, null, 2)
  const parses = async (p: string) => { try { JSON.parse(await $.fs.read(p)); return true } catch { return false } }
  await locked(path, async () => {
    for (const p of [`${path}.tmp`, path]) {
      let ok = false
      for (let i = 0; i < 3 && !ok; i++) { await $.fs.write(p, text); ok = await parses(p) }
      // shortcut: still broken after three writes is left as it is (readJson falls back to the other copy, and an
      // unreadable alpha.json is reported as such); upgrade to an error once callers can handle one.
    }
  })
}
// Read, change and write one JSON file without another write of this process in between.
export async function modifyJson<T>($: Dollar, path: string, fn: (v: T | null) => T | null): Promise<void> {
  await locked(`rmw:${path}`, async () => {
    const v = fn(await readJson<T>($, path))
    if (v !== null) await writeJson($, path, v)
  })
}

// The pack file, changed under the same lock as the pack session's own updates in this process.
export async function modifyPack($: Dollar, id: string, name: string, fn: (p: PackFile) => PackFile): Promise<void> {
  await modifyJson<PackFile>($, `${await runDir($, id)}/pack/${safeId(name, 'pack name')}.json`, (p) => p && fn(p))
}

export async function readRun($: Dollar, id: string) { return readJson<RunFile>($, `${await runDir($, id)}/run.json`) }
export async function readAlpha($: Dollar, id: string) { return readJson<AlphaFile>($, `${await runDir($, id)}/alpha.json`) }
export async function writeAlpha($: Dollar, id: string, a: AlphaFile) { return writeJson($, `${await runDir($, id)}/alpha.json`, a) }
export async function readPack($: Dollar, id: string, name: string) { return readJson<PackFile>($, `${await runDir($, id)}/pack/${safeId(name, 'pack name')}.json`) }
// Same path as readPack(id, p.name): one name, one check.
export async function writePack($: Dollar, id: string, p: PackFile) { return writeJson($, `${await runDir($, id)}/pack/${safeId(p.name, 'pack name')}.json`, p) }

export async function listPacks($: Dollar, id: string): Promise<PackFile[]> {
  const dir = `${await runDir($, id)}/pack`
  const entries = await $.fs.list(dir).catch(() => [])
  const packs = await Promise.all(entries.filter((e) => e.name.endsWith('.json')).map((e) => readJson<PackFile>($, `${dir}/${e.name}`)))
  return packs.filter((p): p is PackFile => p !== null)
}

export const LOG_MAX = 3 * 1024 * 1024
// shortcut: read + write, so two simultaneous appends (or two splits at once, which can duplicate log-<n>.md) can lose a line; fine for one alpha.
// shortcut: a log.md over 4 MiB from 0.6.0 can be neither read nor split; new lines are dropped, not the old ones.
export async function appendLog($: Dollar, id: string, line: string): Promise<void> {
  const dir = await runDir($, id)
  const path = `${dir}/log.md`
  // A fake or older fs without stat throws here: treated as 'no such file'.
  const stat = async (p: string) => { try { const s = await $.fs.stat!(p); return s?.kind === 'file' ? s : null } catch { return null } }
  const exists = async (p: string) => (await stat(p)) !== null
  const size = (await stat(path))?.size ?? null
  if (size !== null && size > LOG_MAX) {
    const old = await $.fs.read(path).catch(() => null)
    if (old === null) return
    for (let n = 1; n <= 1000; n++) {
      if (await exists(`${dir}/log-${n}.md`)) continue
      await $.fs.write(`${dir}/log-${n}.md`, old)
      await $.fs.write(path, `${line}\n`)
      return
    }
    return
  }
  let old = ''
  try { old = await $.fs.read(path) } catch { if (size !== null || (await Promise.resolve().then(() => $.fs.exists!(path)).catch(() => false))) return } // may be there but unreadable: never overwrite
  await $.fs.write(path, `${old}${line}\n`)
}

export async function readVerdict($: Dollar, id: string, pack: string) { return readJson<Verdict>($, `${await runDir($, id)}/verdicts/${safeId(pack, 'pack name')}.json`) }
export async function writeVerdict($: Dollar, id: string, v: Verdict) { return writeJson($, `${await runDir($, id)}/verdicts/${safeId(v.pack, 'pack name')}.json`, v) }

export const BOUNDS: Record<keyof Limits | 'maxHeavy', [number, number]> = {
  maxPack: [1, 12], maxPups: [1, 16], maxHeavy: [1, 12], noNewAt: [10, 100], pause5hAt: [10, 100], pauseWeekAt: [10, 100], handoverAt: [20, 100], packHandoverAt: [20, 100],
  aliveMs: [90_000, 3_600_000], silentMin: [1, 1440], maxBlocks: [1, 100], maxTotalBlocks: [1, 100], maxRejections: [1, 100],
}
// Counts are whole numbers; the percentages and aliveMs may be fractions.
const COUNTS = ['maxPack', 'maxPups', 'maxHeavy', 'maxBlocks', 'maxTotalBlocks', 'maxRejections', 'silentMin']
const inBounds = (k: keyof typeof BOUNDS, v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= BOUNDS[k][0] && v <= BOUNDS[k][1] && (!COUNTS.includes(k) || Number.isInteger(v))
// Only known keys with finite in-bound numbers: a bad value would turn a guard into NaN and switch it off.
export function cleanLimits(raw: unknown): Partial<Limits> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(Object.entries(raw).filter(([k, v]) => k in LIMITS && inBounds(k as keyof Limits, v)))
}
// A bad run.json value (null, NaN) must never switch a guard off.
export const limitsFor = (run: RunFile | null): Limits => ({ ...LIMITS, ...cleanLimits(run?.limits) })
// The first character is a letter or digit: the name lands on a command line and must not read as a flag.
export const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:\[\]-]{0,59}$/
export const cleanModels = (raw: unknown): Partial<Models> =>
  Object.fromEntries(Object.keys(MODELS).map((k) => [k, (raw as any)?.[k]]).filter(([, v]) => typeof v === 'string' && MODEL_NAME.test(v)))
export const modelsFor = (run: RunFile | null): Models => ({ ...MODELS, ...cleanModels(run?.models) })
export async function readKennel($: Dollar): Promise<{ limits: Partial<Limits>; maxHeavy: number; models?: Partial<Models> }> {
  try {
    const j = JSON.parse((await $.fs.read(`${await root($)}/kennel.json`)).replace(/^﻿/, ''))
    const models = cleanModels(j?.models)
    return { limits: cleanLimits(j?.limits), maxHeavy: inBounds('maxHeavy', j?.maxHeavy) ? j.maxHeavy : 2, ...(Object.keys(models).length ? { models } : {}) }
  } catch { return { limits: {}, maxHeavy: 2 } }
}
export function capsLine(run: RunFile): string {
  const l = limitsFor(run)
  const m = modelsFor(run)
  return `Caps: maxPack ${l.maxPack}, maxPups ${l.maxPups}, maxHeavy ${run.maxHeavy ?? 2}.\nModels: build ${m.build}, review ${m.review}, search ${m.search}.`
}

export const newPack = (name: string, extra: Partial<PackFile> = {}): PackFile => ({
  name, sessionId: null, branch: null, worktree: null, status: 'working', contextPct: null, lastStep: '', question: null,
  checks: [], lastFromAlpha: null, blocksInRow: 0, totalBlocks: 0, progressSinceBlock: false, userStop: false, updatedAt: new Date().toISOString(),
  kind: 'build', cwd: null, dependsOn: [], fields: [], report: null, lastProgressAt: new Date().toISOString(), baseline: null, pinned: null, rejections: 0, ...extra,
})
