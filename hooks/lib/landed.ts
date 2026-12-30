// Where finished work is: on the base branch yet, or about to clash with another pack's. The mod only looks: it never merges.
import type { PackFile, RunFile } from './types'
import { gitRaw } from './verify'
import { readVerdict } from './runs'

type Dollar = any
const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i

// run.json is a plain file: only what git itself allows as a branch name counts, and nothing that reads as an option.
export const plainBranch = (b: unknown): b is string => typeof b === 'string' && !!b && !/^-|\.\.|@\{|[\s~^:?*[\\\x00-\x1f\x7f]/.test(b)

// null when git could not tell (no such branch, unknown commit).
export async function isIn($: Dollar, root: string, commit: string, base: string): Promise<boolean | null> {
  if (!HASH.test(commit)) return null
  const code = (await gitRaw($, root, ['merge-base', '--is-ancestor', commit, `refs/heads/${base}`]))?.exitCode
  return code === 0 ? true : code === 1 ? false : null
}

// A pack can write its own file, and these values are printed for the alpha: only a plain name and a full hash count.
export const approvedBuilds = (packs: PackFile[]) => packs.filter((p) => p.kind === 'build' && p.status === 'approved' && HASH.test(p.pinned ?? '') && /^[A-Za-z0-9_-]{1,40}$/.test(p.name))
export const LANDED = 'landed'

// One word group per approved build pack. A squash or rebase gives the work another commit, so "not on" is never "missing".
export async function landedWords($: Dollar, run: RunFile | null, packs: PackFile[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  if (!plainBranch(run?.base) || !run?.root) return out // a hunt from before 0.16, or a project without a branch
  for (const p of approvedBuilds(packs)) {
    // The verdict names the commit that was approved; the pack's own file must agree.
    const v = await readVerdict($, run.id, p.name).catch(() => null)
    if (!v?.approved || v.commit?.toLowerCase() !== p.pinned!.toLowerCase()) { out[p.name] = 'unknown: no approving verdict for the commit in its pack file; tell the user'; continue }
    const at = await isIn($, run.root, p.pinned!, run.base)
    out[p.name] = at ? LANDED : at === false ? `not on ${run.base} (not merged yet, or squashed or rebased)` : `unknown: git could not compare it with ${run.base}`
  }
  return out
}

// Tries the merge in git's object store only: no worktree, index or branch changes. Text conflicts, nothing more.
export async function conflictLines($: Dollar, cwd: string, commit: string, others: { name: string; commit: string }[]): Promise<{ lines: string[]; old: boolean }> {
  const lines: string[] = []
  for (const o of others) {
    if (!HASH.test(o.commit) || !HASH.test(commit)) continue
    const r = await gitRaw($, cwd, ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', commit, o.commit])
    if (r?.exitCode === 129) return { lines, old: true } // git before 2.38 does not know --write-tree
    if (r?.exitCode !== 1) continue
    const files = [...new Set(r.stdout.split('\0').slice(1).filter(Boolean))] // the first field is the tree
    lines.push(`conflicts with ${o.name} in ${files.slice(0, 8).join(', ')}${files.length > 8 ? ` and ${files.length - 8} more` : ''}`)
  }
  return { lines, old: false }
}
