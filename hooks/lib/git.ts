// The commit a worktree (or plain repo) is on, read from its files: $.fs can read but not run git.
type Dollar = { fs: { read: (p: string) => Promise<string> } }

const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i
// Refs git keeps per worktree; every other ref is shared and lives in the common dir.
const PER_WORKTREE = /^(?:HEAD$|refs\/(?:bisect|worktree|rewritten)\/)/
const fwd =(p: string) => p.split(String.fromCharCode(92)).join('/')

// A relative path (the gitdir line may be one) resolved against base, `.` and `..` folded.
function resolve(base: string, p: string): string {
  const out: string[] = []
  for (const s of (/^([A-Za-z]:)?\//.test(p) ? p : `${base}/${p}`).split('/')) {
    if (s === '..') out.pop()
    else if (s !== '.') out.push(s)
  }
  return out.join('/')
}

async function readTrim($: Dollar, p: string): Promise<string | null> { return (await $.fs.read(p).catch(() => null))?.trim() ?? null }
// A worktree has a `.git` file pointing at its gitdir; reading a `.git` folder fails, which means a plain repo.
async function gitDir($: Dollar, c: string): Promise<string | null> {
  const dot = await readTrim($, `${c}/.git`)
  const pointer = dot === null ? null : /^gitdir:\s*(.+)$/.exec(dot)?.[1]
  if (dot !== null && !pointer) return null
  return pointer ? resolve(c, fwd(pointer.trim())) : `${c}/.git`
}

// The branch a worktree has checked out (`bloodhound/<run>/<name>`), or null: detached, gone, or unreadable.
export async function worktreeBranch($: Dollar, cwd: string): Promise<string | null> {
  const gitdir = await gitDir($, fwd(cwd).replace(/\/+$/, ''))
  const head = gitdir ? await readTrim($, `${gitdir}/HEAD`) : null
  return /^ref:\s*refs\/heads\/(\S+)$/.exec(head ?? '')?.[1] ?? null
}

// `git worktree add` keeps this lock until the checkout is done: still there, the worktree is not usable.
export async function halfMade($: Dollar, cwd: string): Promise<boolean> {
  const gitdir = await gitDir($, fwd(cwd).replace(/\/+$/, ''))
  return !!gitdir && (await readTrim($, `${gitdir}/locked`)) === 'initializing'
}

// null when it cannot be told: the caller must treat that as "no".
export async function worktreeHead($: Dollar, cwd: string): Promise<string | null> {
  const read = (p: string) => readTrim($, p)
  const c = fwd(cwd).replace(/\/+$/, '')
  const gitdir = await gitDir($, c)
  if (!gitdir) return null
  const common = await read(`${gitdir}/commondir`)
  const dir = common ? resolve(gitdir, fwd(common)) : gitdir
  // Shared refs (branches, tags) live in the common dir only: a copy in the worktree's own gitdir is never read.
  const follow = async (ref: string, depth: number): Promise<string | null> => {
    if (depth > 3 || ref.includes('..')) return null
    const loose = await read(`${PER_WORKTREE.test(ref) ? gitdir : dir}/${ref}`)
    if (loose !== null) { // a file that exists but is not a hash or a symbolic ref is malformed: no fallback to packed-refs
      if (HASH.test(loose)) return loose.toLowerCase()
      const next = /^ref:\s*(\S+)$/.exec(loose)?.[1]
      return next ? follow(next, depth + 1) : null
    }
    const hit = (await read(`${dir}/packed-refs`))?.split('\n').find((l) => l.trim().endsWith(` ${ref}`))?.split(' ')[0]
    return hit && HASH.test(hit) ? hit.toLowerCase() : null
  }
  return follow('HEAD', 0)
}
