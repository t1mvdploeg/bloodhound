import { test, expect } from 'claude-code/testing'
import { onStartPack, projectOf } from '../hooks/lib/start'
import { newPack } from '../hooks/lib/runs'

// In-memory `$` like the other tests; process.run answers git and claude.
const ROOT = '/h/.claude/bloodhound'
const DIR = `${ROOT}/runs/r1`
const NOW = Date.parse('2026-12-19T12:00:00Z')
const SHA = 'a1b2c3d4e5'.repeat(4)
const WT = '/w/.claude/worktrees/bh-a'
const setup = (pack: any = {}, o: { win?: boolean; gitFails?: boolean; bgFails?: boolean; exe?: boolean; branchExists?: boolean; oldTip?: boolean; timeout?: boolean } = {}) => {
  const files: Record<string, string> = { [`${ROOT}/current`]: 'r1', '/w/.claude/settings.local.json': '{"x":1}' }
  files[`${DIR}/pack/a.json`] = JSON.stringify({ ...newPack('a'), kind: 'build', cwd: WT, status: 'planned', model: 'sonnet', ...pack })
  if (o.exe !== false) files['D:/AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe'] = 'exe'
  const runs: { argv: string[]; cwd?: string }[] = []
  const $ = {
    fs: {
      read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string },
      write: async (p: string, t: string) => { files[p] = t },
      stat: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return { kind: 'file', size: 1 } },
      list: async () => [],
    },
    env: { get: async (n: string) => ({ USERPROFILE: '/h', ...(o.win ? { OS: 'Windows_NT', APPDATA: 'D:\\AppData\\Roaming' } : {}) } as Record<string, string>)[n] },
    clock: { now: async () => NOW },
    session: { id: async () => 'alpha-1', cwd: async () => '/w' },
    process: { run: async (argv: string[], init: any) => {
      runs.push({ argv, cwd: init?.cwd })
      if (argv[0] === 'git') {
        if (o.gitFails) return { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' }
        if (o.branchExists && argv.includes('-b')) return { exitCode: 255, stdout: '', stderr: "fatal: a branch named 'bloodhound/r1/a' already exists" }
        files[`${WT}/.git`] = 'gitdir: /w/.git/worktrees/bh-a'; files['/w/.git/worktrees/bh-a/HEAD'] = o.oldTip ? 'f0e1d2c3b4'.repeat(4) : SHA
        return { exitCode: 0, stdout: '', stderr: '' }
      }
      if (argv.includes('agents')) return { exitCode: 0, stdout: '[]', stderr: '' }
      if (o.timeout) throw new Error('timed out')
      return o.bgFails ? { exitCode: 1, stdout: '', stderr: 'folder not trusted' } : { exitCode: 0, stdout: 'Started background session 1a2b3c4d\n', stderr: '' }
    } },
  }
  return { $, files, runs }
}

test('projectOf: the folder before .claude/worktrees/<name>', () => {
  expect(projectOf('C:\\w x\\.claude\\worktrees\\bh-a')).toBe('C:/w x')
  expect(projectOf('/w/.claude/worktrees/reports-r1/')).toBe('/w')
  expect(projectOf('/w/src')).toBe(null)
})

test('start_pack: worktree from a commit, settings copied, brief written, claude --bg in the worktree', async () => {
  const s = setup()
  const r = await onStartPack(s.$, 'r1', { pack: 'a', brief: 'Build it.\nLine two.', from: SHA })
  expect(r.result).toBe(`Started pack a (session 1a2b3c4d) in ${WT}. New worktree on bloodhound/r1/a from ${SHA.slice(0, 12)}. Brief: ${DIR}/briefs/a.md.`)
  expect(s.runs[0]).toEqual({ argv: ['git', '-C', '/w', 'worktree', 'add', WT, '-b', 'bloodhound/r1/a', SHA], cwd: '/w' })
  expect(s.files[`${WT}/.claude/settings.local.json`]).toBe('{"x":1}')
  expect(s.files[`${DIR}/briefs/a.md`]).toBe('Build it.\nLine two.\n')
  const bg = s.runs.find((x) => x.argv.includes('--bg'))!
  expect(bg).toEqual({ argv: ['claude', '--bg', '--name', 'bh-a', '--model', 'sonnet', '--permission-mode', 'auto', `Your brief is in ${DIR}/briefs/a.md. Read it in full now and follow it.`], cwd: WT })
  expect(s.files[`${DIR}/log.md`]).toContain('pack a started (session 1a2b3c4d)')
})

test('start_pack: on Windows claude.exe behind the npm shim is called, never cmd', async () => {
  const s = setup({}, { win: true })
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })
  expect(s.runs.find((x) => x.argv.includes('--bg'))!.argv[0]).toBe('D:/AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe')
  expect(s.runs.some((x) => x.argv[0] === 'cmd')).toBe(false)
  expect((await onStartPack(setup({}, { win: true, exe: false }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('claude.exe not found')
})

test('start_pack: a research pack gets the marker line and needs its report worktree', async () => {
  const rep = '/w/.claude/worktrees/reports-r1'
  const s = setup({ kind: 'research', cwd: rep })
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('report worktree')
  s.files[`${rep}/.git`] = 'gitdir: /w/.git/worktrees/reports-r1'; s.files['/w/.git/worktrees/reports-r1/HEAD'] = SHA
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })
  expect(s.runs.find((x) => x.argv.includes('--bg'))!.argv.at(-1)).toBe(`bloodhound pack a run r1\nYour brief is in ${DIR}/briefs/a.md. Read it in full now and follow it.`)
  expect(s.runs.some((x) => x.argv[0] === 'git')).toBe(false)
})

test('start_pack: a research pack in a folder without git starts in the project folder; any other pack or a git folder does not', async () => {
  const s = setup({ kind: 'research', cwd: '/w' }, { gitFails: true })
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).result).toBe(`Started pack a (session 1a2b3c4d) in /w. Brief: ${DIR}/briefs/a.md.`)
  const bg = s.runs.find((x) => x.argv.includes('--bg'))!
  expect(bg.cwd).toBe('/w')
  expect(bg.argv.at(-1)).toContain('bloodhound pack a run r1\n')
  expect(s.files['/w/.claude/settings.local.json']).toBe('{"x":1}')
  for (const [pack, o] of [[{ kind: 'research', cwd: '/w' }, {}], [{ kind: 'check', cwd: '/w' }, { gitFails: true }], [{ kind: 'build', cwd: '/w' }, { gitFails: true }], [{ kind: 'research', cwd: '/other' }, { gitFails: true }]] as const)
    expect((await onStartPack(setup(pack, o).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('is not .claude/worktrees/')
})

test('start_pack: refusals', async () => {
  expect((await onStartPack(setup().$, 'r1', { pack: 'nope', brief: 'b' })).deny).toContain('register it with add_pack')
  expect((await onStartPack(setup().$, 'r1', { pack: 'a', brief: ' ' })).deny).toBe('bloodhound: give the brief.')
  expect((await onStartPack(setup().$, 'r1', { pack: 'a', brief: 'b', from: 'abc123' })).deny).toContain('full commit hash')
  expect((await onStartPack(setup({ status: 'approved' }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('is approved')
  expect((await onStartPack(setup({ cwd: '/w/src' }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('is not .claude/worktrees/bh-a')
  // a session that still runs the pack (claude agents lists it) is not doubled
  const live = setup({ sessionId: 'beefbeef-1', updatedAt: new Date().toISOString() })
  const run = live.$.process.run
  live.$.process.run = async (argv: string[], init: any) => (argv.includes('agents') ? { exitCode: 0, stdout: '[{"sessionId":"beefbeef-1"}]', stderr: '' } : run(argv, init))
  expect((await onStartPack(live.$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('claude stop beefbeef')
  expect((await onStartPack(setup({}, { gitFails: true }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toBe('bloodhound: git worktree add failed: fatal: not a git repository')
  expect((await onStartPack(setup({}, { bgFails: true }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('folder not trusted')
})

test('start_pack: an existing worktree is reused; one on another commit than from is refused; settings never overwritten', async () => {
  const s = setup()
  s.files[`${WT}/.git`] = 'gitdir: /w/.git/worktrees/bh-a'; s.files['/w/.git/worktrees/bh-a/HEAD'] = SHA
  s.files[`${WT}/.claude/settings.local.json`] = '{"own":true}'
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b', from: 'f0e1d2c3b4'.repeat(4) })).deny).toContain('already exists on another commit')
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).result).not.toContain('New worktree')
  expect(s.runs.some((x) => x.argv[0] === 'git')).toBe(false)
  expect(s.files[`${WT}/.claude/settings.local.json`]).toBe('{"own":true}')
})

test('start_pack: a pack file changed by its session cannot move the start elsewhere', async () => {
  // another repo, another pack's folder, a dotted path, a check pack posing as build
  expect((await onStartPack(setup({ cwd: '/other/.claude/worktrees/bh-a' }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toBe('bloodhound: /other/.claude/worktrees/bh-a is not in this project (/w).')
  expect((await onStartPack(setup({ cwd: '/w/.claude/worktrees/bh-other' }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('is not .claude/worktrees/bh-a')
  expect((await onStartPack(setup({ cwd: '/w/x/../.claude/worktrees/bh-a' }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('is not .claude/worktrees/bh-a')
  expect((await onStartPack(setup({ kind: 'nope' }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('unknown kind')
  expect((await onStartPack(setup({ model: '--dangerously-skip-permissions x' }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toBe('bloodhound: that model name is not valid.')
  // a relative cwd from add_pack is read against the alpha's folder
  expect((await onStartPack(setup({ cwd: '.claude/worktrees/bh-a' }).$, 'r1', { pack: 'a', brief: 'b' })).result).toContain(`in ${WT}.`)
})

test('start_pack: an existing branch is reused only when git says so, and never on another commit than from', async () => {
  const s = setup({}, { branchExists: true })
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).result).toContain('New worktree on bloodhound/r1/a')
  expect(s.runs.filter((x) => x.argv[0] === 'git').map((x) => x.argv.slice(4))).toEqual([['add', WT, '-b', 'bloodhound/r1/a'], ['add', WT, 'bloodhound/r1/a']])
  expect((await onStartPack(setup({}, { branchExists: true, oldTip: true }).$, 'r1', { pack: 'a', brief: 'b', from: SHA })).deny).toContain('already exists on another commit')
  // any other git error is shown as it is, without a second try
  const g = setup({}, { gitFails: true })
  await onStartPack(g.$, 'r1', { pack: 'a', brief: 'b' })
  expect(g.runs.filter((x) => x.argv[0] === 'git').length).toBe(1)
})

test('start_pack: a claude --bg that does not answer is not reported as a failure to start by hand', async () => {
  expect((await onStartPack(setup({}, { timeout: true }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('It may have started: check claude agents')
})

test('start_pack: on Windows the native ~/.local/bin/claude.exe is tried first', async () => {
  const s = setup({}, { win: true })
  s.files['/h/.local/bin/claude.exe'] = 'exe'
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })
  expect(s.runs.find((x) => x.argv.includes('--bg'))!.argv[0]).toBe('/h/.local/bin/claude.exe')
})
