import { LIMITS } from './types'
import type { AlphaFile, Limits, PackFile, RunFile, Verdict } from './types'

// Loose on purpose: every function only needs fs and env of the engine's `$`.
type Dollar = {
  fs: { read: (p: string) => Promise<string>; write: (p: string, t: string) => Promise<void>; list: (p?: string) => Promise<{ name: string }[]> }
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
// shortcut: $.fs has no rename, so this writes tmp and then the target (not atomic); upgrade when the engine adds rename.
export async function writeJson($: Dollar, path: string, value: unknown): Promise<void> {
  const text = JSON.stringify(value, null, 2)
  await $.fs.write(`${path}.tmp`, text)
  await $.fs.write(path, text)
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

// shortcut: read + write, so two simultaneous appends can lose a line; fine for one alpha.
export async function appendLog($: Dollar, id: string, line: string): Promise<void> {
  const path = `${await runDir($, id)}/log.md`
  const old = await $.fs.read(path).catch(() => '')
  await $.fs.write(path, `${old}${line}\n`)
}

export async function readVerdict($: Dollar, id: string, pack: string) { return readJson<Verdict>($, `${await runDir($, id)}/verdicts/${safeId(pack, 'pack name')}.json`) }
export async function writeVerdict($: Dollar, id: string, v: Verdict) { return writeJson($, `${await runDir($, id)}/verdicts/${safeId(v.pack, 'pack name')}.json`, v) }
export const limitsFor = (run: RunFile | null): Limits => ({ ...LIMITS, ...run?.limits })

export const newPack = (name: string, extra: Partial<PackFile> = {}): PackFile => ({
  name, sessionId: null, branch: null, worktree: null, status: 'working', contextPct: null, lastStep: '', question: null,
  checks: [], lastFromAlpha: null, blocksInRow: 0, totalBlocks: 0, progressSinceBlock: false, userStop: false, updatedAt: new Date().toISOString(),
  kind: 'build', cwd: null, dependsOn: [], fields: [], report: null, lastProgressAt: new Date().toISOString(), baseline: null, pinned: null, rejections: 0, ...extra,
})
