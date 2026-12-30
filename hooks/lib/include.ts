// The git-ignored files a project needs to run (.env and the like), listed by its owner in .worktreeinclude. Claude Code
// copies them into the worktrees it makes itself; a worktree the mod makes gets them here.
type Dollar = any

const MAX_FILES = 200, MAX_FILE = 4 * 1024 * 1024, MAX_ALL = 20 * 1024 * 1024 // 4 MiB is the engine's most for one read

// One sentence for the alpha, names only; '' when the project has no .worktreeinclude. Never throws: a pack without its .env still starts.
export async function copyIncluded($: Dollar, project: string, cwd: string): Promise<string> {
  try {
    if ((await $.fs.read(`${project}/.worktreeinclude`).catch(() => null)) === null) return ''
    const git = (at: string, args: string[], stdin?: string) => $.process.run(['git', '-C', at, ...args], { cwd: at, timeoutMs: 60_000, ...(stdin === undefined ? {} : { stdin }) })
    const listed = await git(project, ['ls-files', '-z', '--others', '--ignored', '--exclude-from=.worktreeinclude'])
    if (listed.exitCode !== 0) return ' .worktreeinclude could not be read by git: nothing copied.'
    // A trailing slash is another repository (a worktree) inside this one.
    const all = (listed.stdout as string).split('\0').filter((p) => p && !p.endsWith('/') && !p.startsWith('.claude/worktrees/'))
    if (!all.length) return ''
    // Only what git ignores in the worktree itself (its commit can have another .gitignore): any other file would count as
    // the pack's uncommitted work, and a secret could be committed.
    const ignored = await git(cwd, ['check-ignore', '-z', '--stdin'], `${all.join('\0')}\0`)
    if (ignored.exitCode > 1) return ' .worktreeinclude: git check-ignore failed, nothing copied.'
    const paths = (ignored.stdout as string).split('\0').filter(Boolean)
    const sizes = await Promise.all(paths.slice(0, MAX_FILES + 1).map(async (p) => (await $.fs.stat(`${project}/${p}`).catch(() => null))?.size ?? 0))
    if (paths.length > MAX_FILES || sizes.reduce((a, b) => a + b, 0) > MAX_ALL) return ` .worktreeinclude names more than ${MAX_FILES} files or 20 MB: nothing copied. Narrow it (no node_modules).`
    const done: string[] = [], failed: string[] = []
    const windows = (await $.env.get('OS')) === 'Windows_NT'
    for (const [i, p] of paths.entries()) {
      if (await $.fs.stat(`${cwd}/${p}`).then(() => true, () => false)) continue // never over a file that is there
      try {
        if (sizes[i]! > MAX_FILE) throw new Error('too large')
        if (windows) await $.fs.write(`${cwd}/${p}`, { base64: (await $.fs.read(`${project}/${p}`, { as: 'bytes' })).base64 })
        else {
          // cp -p keeps the file mode: a secret only its owner may read stays that way.
          const run = async (argv: string[]) => { if ((await $.process.run(argv, { cwd: project, timeoutMs: 60_000 })).exitCode !== 0) throw new Error(argv[0]) }
          await run(['mkdir', '-p', '--', `${cwd}/${p}`.replace(/\/[^/]*$/, '')])
          await run(['cp', '-p', '--', `${project}/${p}`, `${cwd}/${p}`])
        }
        done.push(p)
      } catch { failed.push(p) }
    }
    const names = (l: string[]) => `${l.slice(0, 10).map((p) => p.replace(/[\r\n]/g, ' ')).join(', ')}${l.length > 10 ? ` and ${l.length - 10} more` : ''}`
    return `${done.length ? ` Copied from .worktreeinclude: ${names(done)}.` : ''}${failed.length ? ` Not copied: ${names(failed)}.` : ''}`
  } catch { return ' .worktreeinclude: copying failed.' }
}
