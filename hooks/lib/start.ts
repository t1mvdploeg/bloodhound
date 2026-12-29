// start_pack: the steps the alpha did by hand (worktree, settings copy, brief, `claude --bg` in the right folder) in one tool.
import { appendLog, readPack, runDir, safeId, SAFE_CWD } from './runs'
import { heldBy, isFullHash } from './pack'
import { worktreeHead } from './git'

type Dollar = any
type Res = Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }>

const fwd = (p: string) => p.split(String.fromCharCode(92)).join('/').replace(/\/+$/, '')
// The project a pack folder belongs to: everything before `/.claude/worktrees/<folder>`.
export const projectOf = (cwd: string): string | null => /^(.+)\/\.claude\/worktrees\/[^/]+$/.exec(fwd(cwd))?.[1] ?? null

// `claude` without a shell: on Windows the npm shim is a .cmd that only cmd starts, and cmd mangles a multi-line
// argument, so the real claude.exe behind it is used. null when none is found.
async function claudeExe($: Dollar): Promise<string[] | null> {
  if ((await $.env.get('OS')) !== 'Windows_NT') return ['claude']
  const ok = async (p: string) => (await Promise.resolve().then(() => $.fs.stat(p)).catch(() => null))?.kind === 'file'
  const appData = await $.env.get('APPDATA')
  const npm = appData ? `${fwd(appData)}/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe` : ''
  const home = await $.env.get('USERPROFILE')
  const local = home ? `${fwd(home)}/.local/bin/claude.exe` : ''
  for (const p of [local, npm]) if (p && (await ok(p))) return [p]
  return null
}

async function run($: Dollar, argv: string[], cwd: string): Promise<{ exitCode: number; stdout: string; stderr: string } | null> {
  return Promise.resolve().then(() => $.process.run(argv, { cwd, timeoutMs: 60_000 })).catch(() => null)
}
const firstLine = (r: { stdout: string; stderr: string } | null) => (r ? `${r.stderr}\n${r.stdout}` : 'could not run').trim().split(/\r?\n/)[0]?.slice(0, 200) ?? ''

export async function onStartPack($: Dollar, run_: string, e: any): Res {
  const name = String(e.pack ?? '')
  const p = await readPack($, run_, name).catch(() => null)
  if (!p) return { deny: `bloodhound: no pack ${name}; register it with add_pack first.` }
  safeId(name, 'pack name')
  const brief = String(e.brief ?? '').trim()
  if (!brief) return { deny: 'bloodhound: give the brief.' }
  if (!p.cwd) return { deny: `bloodhound: pack ${name} has no cwd.` }
  if (p.status === 'approved') return { deny: `bloodhound: pack ${name} is approved; register a new pack for more work.` }
  const owner = await heldBy($, p, run_)
  if (owner) return { deny: `bloodhound: session ${owner} still runs pack ${name}. Stop it first (claude stop ${owner.slice(0, 8)}), or tell it with tell_pack.` }
  const from: string | null = e.from == null ? null : String(e.from)
  if (from !== null && !isFullHash(from)) return { deny: 'bloodhound: from must be a full commit hash (git rev-parse <ref>).' }
  // The pack file can be written by the pack session: its folder, kind and model are checked again here, so a
  // changed file cannot start a session in another repo, under another pack's folder, or without its marker.
  if (!['build', 'research', 'check'].includes(p.kind)) return { deny: `bloodhound: pack ${name} has an unknown kind.` }
  const here = fwd(String(await $.session.cwd()))
  const cwd = /^([A-Za-z]:)?\//.test(fwd(p.cwd)) ? fwd(p.cwd) : `${here}/${fwd(p.cwd)}`
  // A folder without git has no worktrees: a research pack runs in the project folder itself, and only there.
  const bare = p.kind === 'research' && cwd.toLowerCase() === here.toLowerCase() ? await run($, ['git', '-C', here, 'rev-parse', '--git-dir'], here) : null
  const noGit = !!bare && bare.exitCode !== 0 && /not a git repository/i.test(bare.stderr)
  const project = noGit ? here : projectOf(cwd)
  const folder = p.kind === 'build' ? `bh-${name}` : `reports-${run_}`
  if (!project || !SAFE_CWD.test(cwd) || cwd.split('/').includes('..') || (!noGit && !cwd.endsWith(`/.claude/worktrees/${folder}`)))
    return { deny: `bloodhound: ${cwd} is not .claude/worktrees/${folder}; start this pack by hand (see the alpha skill).` }
  if (project.toLowerCase() !== here.toLowerCase()) return { deny: `bloodhound: ${cwd} is not in this project (${here}).` }
  const model = typeof e.model === 'string' && e.model.trim() ? e.model.trim() : p.model
  if (model && !/^[A-Za-z0-9._:\[\]-]{1,60}$/.test(model)) return { deny: 'bloodhound: that model name is not valid.' }
  const exe = await claudeExe($)
  if (!exe) return { deny: 'bloodhound: claude.exe not found; start the pack by hand (see the alpha skill).' }

  // A build pack gets its worktree here, unless a restart finds it already there.
  let made = ''
  if (p.kind === 'build') {
    if (!(await worktreeHead($, cwd))) {
      const branch = `bloodhound/${run_}/${name}`
      const fresh = await run($, ['git', '-C', project, 'worktree', 'add', cwd, '-b', branch, ...(from ? [from] : [])], project)
      // The branch survives a removed worktree (an earlier start): only then use it again; any other error is shown.
      const exists = fresh?.exitCode !== 0 && /already exists/i.test(`${fresh?.stderr ?? ''}`)
      const again = exists ? await run($, ['git', '-C', project, 'worktree', 'add', cwd, branch], project) : fresh
      if (again?.exitCode !== 0) return { deny: `bloodhound: git worktree add failed: ${firstLine(again)}` }
      // An old branch tip is not the commit asked for (an integration commit made since).
      if (from && (await worktreeHead($, cwd)) !== from.toLowerCase())
        return { deny: `bloodhound: branch ${branch} already exists on another commit than ${from}. Remove the worktree and the branch, or start without from.` }
      made = ` New worktree on ${branch}${from ? ` from ${from.slice(0, 12)}` : ''}.`
    } else if (from && (await worktreeHead($, cwd)) !== from.toLowerCase()) {
      return { deny: `bloodhound: the worktree ${cwd} already exists on another commit than ${from}. Remove it or start without from.` }
    }
  } else if (!noGit && !(await worktreeHead($, cwd))) {
    return { deny: `bloodhound: the report worktree ${cwd} does not exist yet; make it first (see Report worktree in the alpha skill).` }
  }

  // The worktree has no .claude/ (git-ignored): the project's local settings go along, never over a file already there.
  const settings = `${project}/.claude/settings.local.json`
  const target = `${cwd}/.claude/settings.local.json`
  const text = await $.fs.read(settings).catch(() => null)
  if (text !== null && (await $.fs.read(target).catch(() => null)) === null) await $.fs.write(target, text)

  const path = `${await runDir($, run_)}/briefs/${name}.md`
  await $.fs.write(path, `${brief}\n`)
  // A research or check pack is adopted by the marker line; a build pack by its worktree folder.
  const marker = p.kind === 'build' ? '' : `bloodhound pack ${name} run ${run_}\n`
  const prompt = `${marker}Your brief is in ${path}. Read it in full now and follow it.`
  const r = await run($, [...exe, '--bg', '--name', `bh-${name}`, ...(model ? ['--model', model] : []), '--permission-mode', 'auto', prompt], cwd)
  // A run that timed out may still have started the session: never send the alpha to a second, manual start then.
  if (!r) return { deny: `bloodhound: claude --bg did not answer in time in ${cwd}. It may have started: check claude agents (a bh-${name} session) before you start it again.` }
  if (r.exitCode !== 0) return { deny: `bloodhound: claude --bg failed in ${cwd}: ${firstLine(r)}. Is the folder trusted? Ask the user to run claude there once.` }
  const id = /\b[0-9a-f]{8}\b/.exec(r.stdout)?.[0] ?? '?'
  await appendLog($, run_, `${new Date(await $.clock.now()).toISOString()} pack ${name} started (session ${id}) in ${cwd}`).catch(() => {})
  return { result: `Started pack ${name} (session ${id}) in ${cwd}.${made} Brief: ${path}.` }
}
