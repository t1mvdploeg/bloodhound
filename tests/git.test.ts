import { test, expect } from 'claude-code/testing'
import { worktreeHead } from '../hooks/lib/git'

// In-memory `$.fs`, like runs.test.ts: a path that is not a key throws (a folder cannot be read either).
const A = 'a1b2c3d4e5'.repeat(4)
const B = 'f0e1d2c3b4'.repeat(4)
const fake = (files: Record<string, string>) => ({ fs: { read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string } } })

test('head: a plain repo with a branch (loose ref) or a detached hash', async () => {
  expect(await worktreeHead(fake({ '/r/.git/HEAD': 'ref: refs/heads/main\n', '/r/.git/refs/heads/main': `${A}\n` }), '/r')).toBe(A)
  expect(await worktreeHead(fake({ '/r/.git/HEAD': `${B}\n` }), '/r/')).toBe(B)
})

test('head: a worktree reads its gitdir file, commondir and the loose ref there', async () => {
  const $ = fake({
    '/r/.claude/worktrees/bh-a/.git': 'gitdir: C:/r/.git/worktrees/bh-a\n',
    'C:/r/.git/worktrees/bh-a/HEAD': 'ref: refs/heads/bloodhound/r1/a\n',
    'C:/r/.git/worktrees/bh-a/commondir': '../..\n',
    'C:/r/.git/refs/heads/bloodhound/r1/a': `${A}\n`,
  })
  expect(await worktreeHead($, '/r/.claude/worktrees/bh-a')).toBe(A)
  // a backslash cwd and a relative gitdir line resolve too
  const rel = fake({ '/r/wt/.git': 'gitdir: ../.git/worktrees/wt', '/r/.git/worktrees/wt/HEAD': B })
  expect(await worktreeHead(rel, '\\r\\wt')).toBe(B)
})

test('head: a branch that only lives in packed-refs', async () => {
  const $ = fake({
    '/r/.git/HEAD': 'ref: refs/heads/main\n',
    '/r/.git/packed-refs': `# pack-refs\n${B} refs/heads/other\n${A} refs/heads/main\n^${B}\n`,
  })
  expect(await worktreeHead($, '/r')).toBe(A)
  expect(await worktreeHead(fake({ '/r/.git/HEAD': 'ref: refs/heads/none\n', '/r/.git/packed-refs': `${A} refs/heads/main\n` }), '/r')).toBe(null)
})

const WT = { '/r/wt/.git': 'gitdir: /r/.git/worktrees/wt', '/r/.git/worktrees/wt/commondir': '../..', '/r/.git/refs/heads/main': A }

test('head: a shared ref is read from the common dir, never from the worktree gitdir', async () => {
  const $ = fake({ ...WT, '/r/.git/worktrees/wt/HEAD': 'ref: refs/heads/main', '/r/.git/worktrees/wt/refs/heads/main': B })
  expect(await worktreeHead($, '/r/wt')).toBe(A)
  // a per-worktree ref is read from the worktree gitdir
  const own = fake({ ...WT, '/r/.git/worktrees/wt/HEAD': 'ref: refs/bisect/bad', '/r/.git/worktrees/wt/refs/bisect/bad': B, '/r/.git/refs/bisect/bad': A })
  expect(await worktreeHead(own, '/r/wt')).toBe(B)
})

test('head: packed-refs only when the loose ref is missing; a malformed loose ref is null', async () => {
  const packed = `${B} refs/heads/main\n`
  const base = { ...WT, '/r/.git/worktrees/wt/HEAD': 'ref: refs/heads/main', '/r/.git/packed-refs': packed }
  expect(await worktreeHead(fake(base), '/r/wt')).toBe(A) // the loose ref wins over packed-refs
  const { '/r/.git/refs/heads/main': _, ...noLoose } = base
  expect(await worktreeHead(fake(noLoose), '/r/wt')).toBe(B)
  expect(await worktreeHead(fake({ ...base, '/r/.git/refs/heads/main': 'junk' }), '/r/wt')).toBe(null)
  expect(await worktreeHead(fake({ ...base, '/r/.git/refs/heads/main': '' }), '/r/wt')).toBe(null)
})

test('head: a symbolic ref is followed at most three levels', async () => {
  const chain = (n: number) => Object.fromEntries([['/r/.git/HEAD', 'ref: refs/heads/s1'], ...Array.from({ length: n }, (_, i) => [`/r/.git/refs/heads/s${i + 1}`, i + 1 < n ? `ref: refs/heads/s${i + 2}` : A])])
  expect(await worktreeHead(fake(chain(3)), '/r')).toBe(A)
  expect(await worktreeHead(fake(chain(4)), '/r')).toBe(null)
})

test('head: anything unreadable gives null', async () => {
  expect(await worktreeHead(fake({}), '/r')).toBe(null)
  expect(await worktreeHead(fake({ '/r/.git': 'not a pointer' }), '/r')).toBe(null)
  expect(await worktreeHead(fake({ '/r/.git/HEAD': 'ref: refs/heads/main' }), '/r')).toBe(null) // ref file missing
  expect(await worktreeHead(fake({ '/r/.git/HEAD': 'garbage' }), '/r')).toBe(null)
  expect(await worktreeHead(fake({ '/r/.git/HEAD': 'ref: refs/heads/main', '/r/.git/refs/heads/main': 'nope' }), '/r')).toBe(null)
})
