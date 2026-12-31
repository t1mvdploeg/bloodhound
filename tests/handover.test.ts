import { test, expect } from 'claude-code/testing'
import { onHandoverAlpha, rootOf } from '../hooks/lib/handover'
import { tick } from '../hooks/lib/alpha'

const DIR = '/h/.claude/bloodhound/runs'
const NOW = Date.parse('2026-12-19T12:00:00Z')
// `has` lists the programs that start; every test takes its own run id (the window guard is kept per run).
const setup = (o: { win?: boolean; cwd?: string; has?: string[] } = {}) => {
  const files: Record<string, string> = {}
  const calls: string[][] = []
  let now = NOW
  const has = o.has ?? ['pwsh', 'wt', 'powershell', 'osascript']
  const $ = {
    fs: { read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string }, write: async (p: string, t: string) => { files[p] = t } },
    env: { get: async (n: string) => ({ USERPROFILE: '/h', ...(o.win ? { OS: 'Windows_NT' } : {}) } as Record<string, string>)[n] },
    clock: { now: async () => now },
    session: { id: async () => 'alpha-1', cwd: async () => o.cwd ?? '/w' },
    process: { run: async (argv: string[]) => { calls.push(argv); if (!has.includes(argv[0] === 'env' ? argv[2]! : argv[0]!)) throw new Error('ENOENT'); return { exitCode: 0, stdout: '', stderr: '' } } },
  }
  return { $, files, calls, later: (ms: number) => { now += ms } }
}
const REMOVE = 'Get-ChildItem Env:CLAUDE*, Env:NO_COLOR -ErrorAction SilentlyContinue | Remove-Item'
const HOLD = `if (-not $?) { Read-Host 'claude stopped with an error, press Enter' }`
const claude = (run: string) => `claude --remote-control bh-alpha-${run} -n bh-alpha-${run} '/bloodhound:alpha resume ${run}'`
const ROOT = "C:/w/O'Neil/my work"
const STUCK = "C:\\w\\O'Neil\\my work\\.claude\\worktrees\\reports-x\\docs"

test('rootOf: the project root, also from deep inside a worktree', () => {
  expect(rootOf(STUCK)).toBe(ROOT)
  expect(rootOf('/w/.claude/worktrees/bh-a/')).toBe('/w')
  expect(rootOf('/w/.claude/worktrees/x/.claude/worktrees/reports-r/docs')).toBe('/w/.claude/worktrees/x')
  expect(rootOf('/w/src')).toBe('/w/src')
})

test('handover_alpha: Windows Terminal with pwsh, from inside a worktree', async () => {
  const s = setup({ win: true, cwd: STUCK })
  const r = await onHandoverAlpha(s.$, 'r1', { text: 'state: two packs open' })
  expect(s.files[`${DIR}/r1/handover.md`]).toBe('state: two packs open\n')
  expect(s.calls).toEqual([
    ['pwsh', '-NoProfile', '-Command', 'exit 0'],
    ['wt', 'new-tab', '-d', ROOT, 'pwsh', '-Command', `${REMOVE}\\; ${claude('r1')}\\; ${HOLD}`],
  ])
  expect(r.result).toContain('End your turn now')
  expect(s.files[`${DIR}/r1/log.md`]).toContain('alpha handover')
})

test('handover_alpha: without Windows Terminal a pwsh window, without pwsh powershell', async () => {
  for (const [run, shell, has] of [['r2', 'pwsh', ['pwsh', 'powershell']], ['r3', 'powershell', ['powershell']]] as const) {
    const s = setup({ win: true, cwd: ROOT, has: [...has] })
    expect((await onHandoverAlpha(s.$, run, { text: 'x' })).result).toBeTruthy()
    expect(s.calls.at(-1)).toEqual([shell, '-NoProfile', '-Command',
      `Start-Process ${shell} -WorkingDirectory 'C:/w/O''Neil/my work' -ArgumentList '-Command "${REMOVE}; ${`${claude(run)}; ${HOLD}`.split("'").join("''")}"'`])
    expect(s.calls.some((c) => c[0] === 'cmd' || c[0] === 'bash')).toBe(false)
  }
})

test('handover_alpha: macOS opens a Terminal window without the variables of this session, the command as an argument', async () => {
  const s = setup({ cwd: "/w/o'neil/my work/.claude/worktrees/bh-a" })
  expect((await onHandoverAlpha(s.$, 'r4', { text: 'x' })).result).toBeTruthy()
  expect(s.calls).toEqual([['env', '-i', 'osascript', '-e', 'on run argv', '-e', 'tell application "Terminal" to do script (item 1 of argv)', '-e', 'end run',
    `cd '/w/o'\\''neil/my work' && sh -c 'for v in $(env | sed -nE "s/^(CLAUDE[A-Z0-9_]*|NO_COLOR)=.*/\\1/p"); do unset "$v"; done; exec "$0" "$@"' ${claude('r4')}`]])
})

test('handover_alpha: when nothing starts, the refusal gives the command to paste and a new try is free', async () => {
  const s = setup({ win: true, cwd: ROOT, has: [] })
  const r = await onHandoverAlpha(s.$, 'r5', { text: 'x' })
  expect(r.deny).toContain('handover.md is written')
  expect(r.deny).toContain(`\nSet-Location -LiteralPath 'C:/w/O''Neil/my work'; ${REMOVE}; ${claude('r5')}`)
  expect(s.files[`${DIR}/r5/handover.md`]).toBe('x\n')
  expect((await onHandoverAlpha(s.$, 'r5', { text: 'x' })).deny).toContain('could not open')
  const linux = setup({ has: [] })
  expect((await onHandoverAlpha(linux.$, 'r6', { text: 'x' })).deny).toContain(`\ncd '/w' && ${claude('r6')}`)
})

test('handover_alpha: a second call opens no second window; force or time does; no text no window', async () => {
  const s = setup()
  await onHandoverAlpha(s.$, 'r7', { text: 'one' })
  s.later(30_000)
  const r = await onHandoverAlpha(s.$, 'r7', { text: 'two' })
  expect(r.deny).toContain('30 s ago')
  expect(r.deny).toContain('force: true')
  expect(s.files[`${DIR}/r7/handover.md`]).toBe('two\n')
  expect(s.calls.length).toBe(1)
  expect((await onHandoverAlpha(s.$, 'r7', { text: 'two', force: true })).result).toBeTruthy()
  s.later(121_000)
  expect((await onHandoverAlpha(s.$, 'r7', { text: 'two' })).result).toBeTruthy()
  expect(s.calls.length).toBe(3)
  expect((await onHandoverAlpha(s.$, 'r8', { text: '  ' })).deny).toContain('every correction or preference the user gave')
  expect(s.calls.length).toBe(3)
})

// The old alpha's tick: `owner` is the session alpha.json names.
const ticking = (run: string) => {
  const s = setup()
  const submits: string[] = []
  let role: any = { role: 'alpha', run, name: null }
  const owner = (id: string) => { s.files[`${DIR}/${run}/alpha.json`] = JSON.stringify({ sessionName: id, heartbeat: new Date(NOW).toISOString(), contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null }) }
  owner('alpha-1')
  s.files['/h/.claude/bloodhound/current'] = run
  const $: any = {
    ...s.$,
    fs: { ...s.$.fs, list: async () => [] },
    session: { ...s.$.session, usage: async () => ({ rateLimits: [], context: { window: 1 } }) },
    state: { get: async () => ({ value: role }), set: async (r: any, v: any) => { if (r.key === 'role') role = v } },
    prompt: { submit: async (a: { text: string }) => { submits.push(a.text) } },
  }
  return { ...s, $, submits, owner }
}

test('tick: the old alpha closes itself once when the new one took over', async () => {
  const s = ticking('t0')
  const commands: string[] = []
  s.$.command = { run: async (c: any) => { commands.push(c.command); return {} } }
  await onHandoverAlpha(s.$, 't0', { text: 'x' })
  await tick(s.$)
  expect(commands).toEqual([])
  s.owner('alpha-2')
  await tick(s.$)
  await tick(s.$)
  for (let i = 0; i < 20; i++) await Promise.resolve()
  expect(commands).toEqual(['exit'])
  expect(s.submits).toEqual([])
})

test('tick: an old alpha that cannot close itself says once that the new one took over', async () => {
  const s = ticking('t1')
  await onHandoverAlpha(s.$, 't1', { text: 'x' })
  s.owner('alpha-2')
  await tick(s.$)
  await tick(s.$)
  for (let i = 0; i < 20; i++) await Promise.resolve()
  expect(s.submits).toEqual(['[bloodhound] the new alpha took over. Tell the user in one line that the hunt goes on in bh-alpha-t1 and that this window can be closed, then do nothing more.'])
})

test('tick: no takeover within 3 minutes gives one notice per opened terminal, with the command', async () => {
  const s = ticking('t2')
  await onHandoverAlpha(s.$, 't2', { text: 'x' })
  s.later(180_000)
  await tick(s.$)
  expect(s.submits).toEqual([])
  s.later(1_000)
  await tick(s.$)
  await tick(s.$)
  expect(s.submits.length).toBe(1)
  expect(s.submits[0]).toContain('did not take over')
  expect(s.submits[0]).toContain('force: true')
  expect(s.submits[0]).toContain(`\ncd '/w' && ${claude('t2')}`)
  await onHandoverAlpha(s.$, 't2', { text: 'x', force: true })
  s.later(181_000)
  await tick(s.$)
  expect(s.submits.length).toBe(2)
})

test('tick: without a handover from this session the old alpha stays quiet', async () => {
  const s = ticking('t3')
  s.later(600_000)
  await tick(s.$)
  s.owner('alpha-2')
  await tick(s.$)
  expect(s.submits).toEqual([])
})

test('rootOf: a root that is itself a worktree stays; only the plugin\'s folders are stripped', () => {
  expect(rootOf('/w/.claude/worktrees/feat')).toBe('/w/.claude/worktrees/feat')
  expect(rootOf('/w/.claude/worktrees/feat/.claude/worktrees/bh-x/docs')).toBe('/w/.claude/worktrees/feat')
})
