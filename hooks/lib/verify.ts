// What the mod runs itself, so "the tests pass" is an exit code and not a sentence.
import { IMAGE } from './check'

type Dollar = any
type Out = { exitCode: number; stdout: string; stderr: string }

const fwd = (p: string) => p.split(String.fromCharCode(92)).join('/')
export const isAbs = (p: string) => /^([A-Za-z]:)?\//.test(fwd(p))
export const absIn = (folder: string, p: string) => (isAbs(p) ? fwd(p) : `${fwd(folder).replace(/\/+$/, '')}/${fwd(p)}`)

// Whatever the exit code; null when git could not run.
export async function gitRaw($: Dollar, cwd: string, args: string[]): Promise<Out | null> {
  return Promise.resolve().then(() => $.process.run(['git', ...args], { cwd, timeoutMs: 60_000 })).catch(() => null)
}
// null when git failed or could not run.
async function git($: Dollar, cwd: string, args: string[]): Promise<Out | null> {
  const r = await gitRaw($, cwd, args)
  return r?.exitCode === 0 ? r : null
}

// The shell a verify command runs in, with pipefail: `npm test | tail` must not turn red tests green. Windows: the bash.exe that Git brings, never cmd (it reads quotes and && its own way),
// nor a `bash` from the PATH (that may be WSL, with another file system).
export async function shell($: Dollar, cwd: string): Promise<string[] | null> {
  const file = async (p: string) => (await Promise.resolve().then(() => $.fs.stat(p)).catch(() => null))?.kind === 'file'
  const PIPE = ['-o', 'pipefail', '-c']
  if ((await $.env.get('OS')) !== 'Windows_NT') {
    for (const p of ['/bin/bash', '/usr/bin/bash']) if (await file(p)) return [p, ...PIPE]
    return ['sh', '-c'] // shortcut: plain sh has no pipefail everywhere; the skill says no pipe in verify
  }
  const at = fwd((await git($, cwd, ['--exec-path']))?.stdout.trim() ?? '')
  const top = /^(.+)\/(?:mingw\w*|clang\w*|ucrt\w*)\/libexec\/git-core$/.exec(at)?.[1]
  const exe = top ? `${top}/bin/bash.exe` : null
  return exe && (await file(exe)) ? [exe, ...PIPE] : null
}

export const VERIFY_MS = 600_000 // the engine's most for one command
const TAIL = 40
export type Ran = { ok: boolean; exitCode: number; seconds: number; tail: string }
export async function runVerify($: Dollar, cwd: string, command: string): Promise<Ran | { error: string }> {
  const sh = await shell($, cwd)
  if (!sh) return { error: 'no Git Bash found (looked next to git --exec-path); a verify command runs in bash' }
  const t0: number = await $.clock.now()
  const took = async () => Math.round(((await $.clock.now()) - t0) / 1000)
  let r: Out
  try { r = await $.process.run([...sh, command], { cwd, timeoutMs: VERIFY_MS }) } catch (e) {
    return { error: (await took()) >= VERIFY_MS / 1000 - 5 ? 'it took longer than 10 minutes and was stopped' : `it could not run: ${String((e as any)?.message ?? e).slice(0, 200)}` }
  }
  const lines = `${r.stdout}\n${r.stderr}`.split(/\r?\n/).filter((l) => l.trim())
  return { ok: r.exitCode === 0, exitCode: r.exitCode, seconds: await took(), tail: lines.slice(-TAIL).map((l) => l.slice(0, 300)).join('\n') }
}

// Uncommitted work, one `XY path` line each; null when git could not tell. Not counted: the settings copy start_pack
// makes, and loose screenshots (evidence, not work).
export async function dirty($: Dollar, cwd: string): Promise<string[] | null> {
  const r = await git($, cwd, ['status', '--porcelain', '--untracked-files=all'])
  if (!r) return null
  return r.stdout.split(/\r?\n/).filter((l) => {
    const path = l.slice(3).replace(/^"|"$/g, '')
    return l.trim() && path !== '.claude/settings.local.json' && !(l.startsWith('??') && IMAGE.test(path))
  })
}

// Paths that differ between two commits; null when git could not tell.
export async function changedFiles($: Dollar, cwd: string, from: string, to: string): Promise<string[] | null> {
  const r = await git($, cwd, ['diff', '--name-only', '-z', from, to])
  return r && r.stdout.split('\0').filter(Boolean)
}
