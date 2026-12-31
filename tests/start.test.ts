import { test, expect } from 'claude-code/testing'
import { onStartPack, projectOf, reportWorktree } from '../hooks/lib/start'
import { newPack } from '../hooks/lib/runs'

// In-memory `$` like the other tests; process.run answers git and claude.
const ROOT = '/h/.claude/bloodhound'
const DIR = `${ROOT}/runs/r1`
const NOW = Date.parse('2026-12-19T12:00:00Z')
const SHA = 'a1b2c3d4e5'.repeat(4)
const WT = '/w/.claude/worktrees/bh-a'
const setup = (pack: any = {}, o: { win?: boolean; gitFails?: boolean; bgFails?: boolean; exe?: boolean; branchExists?: boolean; oldTip?: boolean; timeout?: boolean; notIgnored?: boolean; slowGit?: boolean } = {}) => {
  const files: Record<string, string> = { [`${ROOT}/current`]: 'r1', '/w/.claude/settings.local.json': '{"x":1}' }
  files[`${DIR}/pack/a.json`] = JSON.stringify({ ...newPack('a'), kind: 'build', cwd: WT, status: 'planned', model: 'sonnet', ...pack })
  if (o.exe !== false) files['D:/AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe'] = 'exe'
  const runs: { argv: string[]; cwd?: string; timeoutMs?: number }[] = []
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
      runs.push({ argv, cwd: init?.cwd, timeoutMs: init?.timeoutMs })
      if (argv[0] === 'git') {
        if (argv.includes('check-ignore')) return { exitCode: o.gitFails ? 128 : o.notIgnored ? 1 : 0, stdout: '', stderr: o.gitFails ? 'fatal: not a git repository' : '' }
        if (o.gitFails) return { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' }
        if (o.branchExists && argv.includes('-b')) return { exitCode: 255, stdout: '', stderr: "fatal: a branch named 'bloodhound/r1/a' already exists" }
        files[`${WT}/.git`] = 'gitdir: /w/.git/worktrees/bh-a'; files['/w/.git/worktrees/bh-a/HEAD'] = o.oldTip ? 'f0e1d2c3b4'.repeat(4) : SHA
        return { exitCode: 0, stdout: '', stderr: '' }
      }
      if (argv.includes('agents')) return { exitCode: 0, stdout: '[]', stderr: '' }
      if (o.exe === false) throw new Error('ENOENT')
      if (argv[1] === '--version') return { exitCode: 0, stdout: '2.1.346 (Claude Code)', stderr: '' }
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
  expect(s.runs.find((x) => x.argv.includes('worktree'))).toEqual({ argv: ['git', '-C', '/w', 'worktree', 'add', WT, '-b', 'bloodhound/r1/a', SHA], cwd: '/w', timeoutMs: 600_000 })
  expect(s.files[`${WT}/.claude/settings.local.json`]).toBe('{"x":1}')
  expect(s.files[`${DIR}/briefs/a.md`]).toBe('Build it.\nLine two.\n')
  const bg = s.runs.find((x) => x.argv.includes('--bg'))!
  expect(bg).toEqual({ argv: ['claude', '--bg', '--name', 'bh-a', '--model', 'sonnet', '--permission-mode', 'auto', `Your brief is in ${DIR}/briefs/a.md. Read it in full now and follow it.`], cwd: WT, timeoutMs: 60_000 })
  expect(s.files[`${DIR}/log.md`]).toContain('pack a started (session 1a2b3c4d)')
})

test('start_pack: on Windows claude.exe behind the npm shim is called, never cmd', async () => {
  const s = setup({}, { win: true })
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })
  expect(s.runs.find((x) => x.argv.includes('--bg'))!.argv[0]).toBe('D:/AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe')
  expect(s.runs.some((x) => x.argv[0] === 'cmd')).toBe(false)
  expect((await onStartPack(setup({}, { win: true, exe: false }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('the claude command was not found')
})

test('start_pack: a research pack gets the marker line', async () => {
  const rep = '/w/.claude/worktrees/reports-r1'
  const s = setup({ kind: 'research', cwd: rep })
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
  expect((await onStartPack(setup({}, { gitFails: true }).$, 'r1', { pack: 'a', brief: 'b' })).deny).toBe('bloodhound: git check-ignore failed in /w: fatal: not a git repository')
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
  expect(s.runs.filter((x) => x.argv.includes('add')).map((x) => x.argv.slice(4))).toEqual([['add', WT, '-b', 'bloodhound/r1/a'], ['add', WT, 'bloodhound/r1/a']])
  expect((await onStartPack(setup({}, { branchExists: true, oldTip: true }).$, 'r1', { pack: 'a', brief: 'b', from: SHA })).deny).toContain('already exists on another commit')
  // any other git error is shown as it is, without a second try
  const g = setup()
  const real = g.$.process.run
  let adds = 0
  g.$.process.run = async (argv: string[], init: any) => (argv.includes('add') ? (adds++, { exitCode: 128, stdout: '', stderr: 'fatal: disk full' }) : real(argv, init))
  expect((await onStartPack(g.$, 'r1', { pack: 'a', brief: 'b' })).deny).toBe('bloodhound: git worktree add failed: fatal: disk full')
  expect(adds).toBe(1)
})

test('start_pack: without the claude command nothing is made and the alpha hears why', async () => {
  const s = setup({}, { exe: false })
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain('the claude command was not found')
  expect(s.runs.some((x) => x.argv.includes('worktree') || x.argv.includes('--bg'))).toBe(false)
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

test('start_pack: the model is its own, else the pack\'s, else the run\'s for the kind', async () => {
  const used = async (pack: any, extra: any = {}, run?: any) => {
    const s = setup(pack)
    if (run) s.files[`${DIR}/run.json`] = JSON.stringify(run)
    const rep = '/w/.claude/worktrees/reports-r1'
    s.files[`${rep}/.git`] = 'gitdir: /w/.git/worktrees/reports-r1'; s.files['/w/.git/worktrees/reports-r1/HEAD'] = SHA
    await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b', ...extra })
    const argv = s.runs.find((x) => x.argv.includes('--bg'))!.argv
    return argv[argv.indexOf('--model') + 1]
  }
  const models = { build: 'b-1', review: 'r-1', search: 's-1' }
  const rep = { cwd: '/w/.claude/worktrees/reports-r1', model: null }
  expect(await used({}, { model: 'haiku' }, { models })).toBe('haiku')
  expect(await used({}, {}, { models })).toBe('sonnet')
  expect(await used({ model: null }, {}, { models })).toBe('b-1')
  expect(await used({ kind: 'research', ...rep }, {}, { models })).toBe('b-1')
  expect(await used({ kind: 'check', ...rep }, {}, { models })).toBe('r-1')
  expect(await used({ kind: 'check', ...rep })).toBe('opus')
})

const REP = '/w/.claude/worktrees/reports-r1'
const REPGIT = '/w/.git/worktrees/reports-r1'
// Git as far as these tests need it: a worktree add writes the .git file and HEAD, at `head` or the commit asked for.
const gitFake = (s: ReturnType<typeof setup>, o: { head?: string; dies?: boolean } = {}) => {
  const real = s.$.process.run
  s.$.process.run = async (argv: string[], init: any) => {
    if (!argv.includes('worktree')) return real(argv, init)
    s.runs.push({ argv, cwd: init?.cwd, timeoutMs: init?.timeoutMs })
    if (argv.includes('remove')) { delete s.files[`${REP}/.git`]; delete s.files[`${REPGIT}/HEAD`]; return { exitCode: 0, stdout: '', stderr: '' } }
    s.files[`${REP}/.git`] = `gitdir: ${REPGIT}`
    s.files[`${REPGIT}/HEAD`] = argv.length > 7 ? argv[7]! : o.head ?? SHA
    if (o.dies) throw new Error('timed out')
    return { exitCode: 0, stdout: '', stderr: '' }
  }
  return s
}
const adds = (s: ReturnType<typeof setup>) => s.runs.filter((x) => x.argv.includes('add'))
const runJson = (s: ReturnType<typeof setup>) => JSON.parse(s.files[`${DIR}/run.json`]!)

test('start_pack: makes the report worktree once, keeps its commit in run.json and uses that one again', async () => {
  const s = gitFake(setup({ kind: 'research', cwd: REP }))
  s.files[`${DIR}/run.json`] = '{"id":"r1"}'
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).result).toContain(`in ${REP}.`)
  expect(adds(s)).toEqual([{ argv: ['git', '-C', '/w', 'worktree', 'add', '--detach', REP], cwd: '/w', timeoutMs: 600_000 }])
  expect(runJson(s).reportCommit).toBe(SHA)
  expect(s.files[`${DIR}/log.md`]).toContain(`report worktree ${REP} made at ${SHA}`)
  expect(await reportWorktree(s.$, 'r1', '/w')).toBe(null)
  expect(adds(s).length).toBe(1)
  // removed: it comes back on the stored commit, wherever the project has moved
  delete s.files[`${REP}/.git`]; delete s.files[`${REPGIT}/HEAD`]
  await reportWorktree(s.$, 'r1', '/w')
  expect(adds(s)[1]!.argv.slice(5)).toEqual(['--detach', REP, SHA])
})

test('worktrees: nothing is made while .claude/worktrees/ is not ignored', async () => {
  for (const pack of [{}, { kind: 'research', cwd: REP }]) {
    const s = setup(pack, { notIgnored: true })
    expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).deny).toBe('bloodhound: .claude/worktrees/ is not git-ignored. Add the line .claude/worktrees/ to /w/.gitignore, then retry.')
    expect(s.runs.some((x) => x.argv.includes('add') || x.argv.includes('--bg'))).toBe(false)
  }
})

test('worktrees: a checkout that is cut off is removed; a half-made one that stayed is refused', async () => {
  const s = gitFake(setup({ kind: 'research', cwd: REP }), { dies: true })
  expect((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })).deny).toBe('bloodhound: git worktree add failed for the report worktree: could not run')
  expect(s.runs.at(-1)!.argv).toEqual(['git', '-C', '/w', 'worktree', 'remove', '-f', '-f', REP])
  expect(s.files[`${REP}/.git`]).toBe(undefined)
  for (const [pack, cwd, gitdir] of [[{ kind: 'research', cwd: REP }, REP, REPGIT], [{}, WT, '/w/.git/worktrees/bh-a']] as const) {
    const h = setup(pack)
    h.files[`${cwd}/.git`] = `gitdir: ${gitdir}`; h.files[`${gitdir}/HEAD`] = SHA; h.files[`${gitdir}/locked`] = 'initializing\n'
    expect((await onStartPack(h.$, 'r1', { pack: 'a', brief: 'b' })).deny).toContain(`${cwd} is half-made`)
    expect(h.runs.some((x) => x.argv.includes('--bg'))).toBe(false)
  }
})

test('start_pack: the start commit is kept once; a branch from an earlier start names none', async () => {
  const pk = (s: any) => JSON.parse(s.files[`${DIR}/pack/a.json`])
  const s = setup()
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'b' })
  expect(pk(s).startCommit).toBe(SHA)
  const kept = setup({ startCommit: 'f'.repeat(40) })
  await onStartPack(kept.$, 'r1', { pack: 'a', brief: 'b' })
  expect(pk(kept).startCommit).toBe('f'.repeat(40))
  const again = setup({}, { branchExists: true })
  await onStartPack(again.$, 'r1', { pack: 'a', brief: 'b' })
  expect(pk(again).startCommit).toBeUndefined()
})

// A project with a .worktreeinclude: `listed` matches it, `ignored` is what git ignores of that.
const including = (listed: string[], ignored: string[], pack: any = {}, o: any = {}) => {
  const s = setup(pack, o)
  s.files['/w/.worktreeinclude'] = 'x'
  for (const p of listed) s.files[`/w/${p}`] = `secret of ${p}`
  const plain = s.$.process.run, read = s.$.fs.read, fs = s.$.fs as any
  fs.read = async (p: string, o?: any) => (o?.as === 'bytes' ? { base64: await read(p) } : read(p))
  fs.write = async (p: string, t: any) => { s.files[p] = typeof t === 'string' ? t : t.base64 }
  s.$.process.run = async (argv: string[], init: any) => {
    if (argv.includes('ls-files')) return { exitCode: 0, stdout: listed.map((p) => `${p}\0`).join(''), stderr: '' }
    if (argv[0] === 'mkdir') return { exitCode: 0, stdout: '', stderr: '' }
    if (argv[0] === 'cp') { if (o.cpFails) return { exitCode: 1, stdout: '', stderr: 'denied' }; s.files[argv[4]!] = s.files[argv[3]!]!; s.runs.push({ argv }); return { exitCode: 0, stdout: '', stderr: '' } }
    if (argv.includes('--stdin')) s.runs.push({ argv, cwd: init.cwd })
    if (argv.includes('--stdin')) return { exitCode: ignored.length ? 0 : 1, stdout: ignored.map((p) => `${p}\0`).join(''), stderr: '' }
    return plain(argv, init)
  }
  return s
}

test('start_pack: ignored files from .worktreeinclude go along, by name only and never over a file', async () => {
  const s = including(['.env', 'loose.txt', 'sub/.env'], ['.env', 'sub/.env'])
  s.files[`${WT}/sub/.env`] = 'mine'
  const r: any = await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' })
  expect(r.result).toContain('Copied from .worktreeinclude: .env.')
  expect(r.result).not.toContain('secret of')
  expect([s.files[`${WT}/.env`], s.files[`${WT}/sub/.env`], s.files[`${WT}/loose.txt`]]).toEqual(['secret of .env', 'mine', undefined])
})

test('start_pack: too many files or a failing copy never hold the start up', async () => {
  const many = Array.from({ length: 201 }, (_, i) => `node_modules/${i}`)
  const s = including(many, many)
  const r: any = await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' })
  expect(r.result).toContain('nothing copied')
  expect(s.files[`${WT}/node_modules/0`]).toBe(undefined)
  const t = including(['.env'], ['.env'], {}, { cpFails: true })
  expect(((await onStartPack(t.$, 'r1', { pack: 'a', brief: 'x' })) as any).result).toContain('Not copied: .env')
})

test('start_pack: the report worktree gets them too', async () => {
  const cwd = '/w/.claude/worktrees/reports-r1'
  const s = including(['.env'], ['.env'], { kind: 'research', cwd })
  s.files[`${cwd}/.git`] = 'gitdir: /w/.git/worktrees/reports-r1'; s.files['/w/.git/worktrees/reports-r1/HEAD'] = SHA
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' })
  expect(s.files[`${cwd}/.env`]).toBe('secret of .env')
})

test('start_pack: the first test run happens in a new worktree before the session starts, not on a restart', async () => {
  const s = setup(), seen: number[] = []
  const before = async () => { seen.push(s.runs.filter((r) => r.argv.includes('--bg')).length); return { note: ' RED' } }
  expect(((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' }, before)) as any).result).toContain(' RED')
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' }, before)
  expect(seen).toEqual([0])
})

test('start_pack: the worktree decides what is ignored; the mode of a secret is kept, and Windows copies bytes', async () => {
  const s = including(['.env'], ['.env'])
  await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' })
  expect(s.runs.find((r) => r.argv.includes('--stdin'))?.cwd).toBe(WT)
  expect(s.runs.find((r) => r.argv[0] === 'cp')?.argv).toEqual(['cp', '-p', '--', '/w/.env', `${WT}/.env`])
  const w = including(['.env'], ['.env'], {}, { win: true })
  await onStartPack(w.$, 'r1', { pack: 'a', brief: 'x' })
  expect(w.files[`${WT}/.env`]).toBe('secret of .env')
  expect(w.runs.some((r) => r.argv[0] === 'cp')).toBe(false)
})

test('start_pack: a pause that came during the first test run starts no session; the next call uses the worktree', async () => {
  const s = setup()
  const r: any = await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' }, async () => ({ note: '', deny: 'PAUSED.' }))
  expect(r.deny).toContain('PAUSED. The worktree of a is ready')
  expect(s.runs.some((x) => x.argv.includes('--bg'))).toBe(false)
  expect(((await onStartPack(s.$, 'r1', { pack: 'a', brief: 'x' })) as any).result).toContain('Started pack a')
})
