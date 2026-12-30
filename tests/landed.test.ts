import { test, expect } from 'claude-code/testing'
import { conflictLines, isIn, landedWords, plainBranch } from '../hooks/lib/landed'
import { firstRun, onAddPack, onCheckLanded, onNeedsUser, onStart, onTellPack, onVerdict, tick } from '../hooks/lib/alpha'
import { stop } from '../hooks/lib/commands'
import { onDone } from '../hooks/lib/pack'
import { newPack } from '../hooks/lib/runs'
import { QUESTIONS } from '../hooks/lib/intake'

const ROOT = '/h/.claude/bloodhound'
const DIR = `${ROOT}/runs/r1`
const NOW = Date.parse('2026-12-30T12:00:00Z')
const A = 'a1b2c3d4e5'.repeat(4), B = 'b1b2c3d4e5'.repeat(4), C = 'c1b2c3d4e5'.repeat(4)
const WT = (n: string) => `/p/.claude/worktrees/bh-${n}`
type Out = { exitCode: number; stdout?: string; stderr?: string }

// `inBase`: commits on main; `merge` answers merge-tree; `suite` answers a verify command.
const setup = (o: { packs?: Record<string, any>; run?: any; branch?: string; status?: string; inBase?: string[]; merge?: Out; suite?: (cmd: string) => Out; git?: (argv: string[]) => Out | undefined; role?: any; now?: () => number } = {}) => {
  const files: Record<string, string> = {
    [`${ROOT}/current`]: 'r1',
    [`${DIR}/run.json`]: JSON.stringify({ id: 'r1', goal: 'g', createdAt: '2026-12-30T10:00:00Z', root: '/p', base: 'main', ...o.run }),
    [`${DIR}/alpha.json`]: JSON.stringify({ sessionName: 'me', heartbeat: new Date(NOW).toISOString(), contextPct: null, usage: { fiveHour: null, week: null, resetsAt: null }, paused: null }),
    '/p/.git/HEAD': `ref: refs/heads/${o.branch ?? 'main'}\n`,
  }
  for (const [n, p] of Object.entries(o.packs ?? {})) {
    files[`${DIR}/pack/${n}.json`] = JSON.stringify({ ...newPack(n, { cwd: WT(n) }), ...p })
    if (p.signedCommit) files[`${WT(n)}/.git/HEAD`] = p.signedCommit
    if (p.pinned) files[`${DIR}/verdicts/${n}.json`] = JSON.stringify({ pack: n, approved: true, commit: p.pinned, round: 1 })
  }
  const state: Record<string, any> = { role: o.role ?? { role: 'alpha', run: 'r1', name: null } }
  const git: string[][] = [], suites: { cmd: string; cwd: string }[] = [], sent: any[] = [], submits: string[] = []
  const $: any = {
    process: { run: async (argv: string[], init: any) => {
      const out = (r: Out) => ({ stdout: '', stderr: '', ...r })
      if (argv[0] === 'sh') { suites.push({ cmd: argv[2]!, cwd: init.cwd }); return out(o.suite ? o.suite(argv[2]!) : { exitCode: 0, stdout: 'ok' }) }
      if (argv[0] !== 'git') return out({ exitCode: 1 })
      git.push(argv)
      const own = o.git?.(argv)
      if (own) return out(own)
      if (argv[1] === 'merge-base') return out({ exitCode: argv[4] !== 'refs/heads/main' ? 128 : (o.inBase ?? []).includes(argv[3]!) ? 0 : 1 })
      if (argv[1] === 'merge-tree') return out(o.merge ?? { exitCode: 0 })
      if (argv[1] === 'status') return out({ exitCode: 0, stdout: o.status ?? '' })
      return out({ exitCode: 0 })
    } },
    fs: {
      read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p]! },
      write: async (p: string, t: string) => { files[p] = t },
      stat: async () => { throw new Error('ENOENT') },
      list: async (d?: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1) })),
    },
    env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
    state: { get: async (r: any) => ({ value: state[r.key] }), set: async (r: any, v: any) => { state[r.key] = v } },
    clock: { now: async () => (o.now ? o.now() : NOW), every: () => ({ cancel() {} }) },
    prompt: { submit: async (a: any) => { submits.push(a.text) } },
    agent: { list: async () => [] },
    tool: { register: async () => {}, check: async () => null },
    ui: { open: async () => ({}), close: async () => {}, notify: async () => {} },
    session: { id: async () => 'me', cwd: async () => '/p', send: async (a: any) => { sent.push(a) }, usage: async () => ({ rateLimits: [], context: { window: 1 } }) },
  }
  const pack = (n: string) => JSON.parse(files[`${DIR}/pack/${n}.json`]!)
  const run = () => JSON.parse(files[`${DIR}/run.json`]!)
  // What the alpha remembers of its own registrations.
  const known = (...names: string[]) => { state.registered = { run: 'r1', packs: Object.fromEntries(names.map((n) => { const p = pack(n); return [n, { kind: p.kind, verify: p.verify ?? null, verifyBy: p.verifyBy ?? null, cwd: p.cwd }] })) } }
  return { $, files, git, suites, sent, submits, pack, run, known, log: () => files[`${DIR}/log.md`] ?? '' }
}
const ok = (pinned: string, extra: any = {}) => ({ status: 'approved', pinned, verify: 'npm test', ...extra })

test('isIn: exit 0 is yes, 1 is no, anything else or a bad hash is unknown', async () => {
  const s = setup({ inBase: [A] })
  expect([await isIn(s.$, '/p', A, 'main'), await isIn(s.$, '/p', B, 'main'), await isIn(s.$, '/p', A, 'gone'), await isIn(s.$, '/p', '--all', 'main')]).toEqual([true, false, null, null])
})

test('check_landed: green on the base branch, one run per command, in the project folder', async () => {
  const s = setup({ inBase: [A, B], packs: { a: ok(A), b: ok(B), r: { kind: 'research', status: 'approved' } } })
  s.known('a', 'b')
  const r = await onCheckLanded(s.$)
  expect(r.result).toBe('Landing check on main:\n- a: landed, tests green\n- b: landed, tests green')
  expect(s.suites).toEqual([{ cmd: 'npm test', cwd: '/p' }])
  expect(s.run().landed).toEqual({ a: 'landed, tests green', b: 'landed, tests green' })
  expect(s.git.some((g) => ['merge', 'push', 'checkout', 'commit'].includes(g[1]!))).toBe(false)
})

test('check_landed: red tests come with their output; a squashed commit is never called missing', async () => {
  const s = setup({ inBase: [A], packs: { a: ok(A), b: ok(B) }, suite: () => ({ exitCode: 1, stdout: '2 failed' }) })
  s.known('a', 'b')
  const r = (await onCheckLanded(s.$)).result!
  expect(r).toContain('- a: landed, tests red')
  expect(r).toContain('- b: not on main (not merged yet, or squashed or rebased)')
  expect(r).toContain('2 failed')
  expect(r).not.toContain('missing')
})

test('check_landed: another branch or uncommitted work means no tests, with the reason', async () => {
  for (const [o, why] of [[{ branch: 'dev' }, 'the project is on dev, not on main'], [{ status: ' M x.ts\n' }, 'uncommitted work in the project (M x.ts)']] as const) {
    const s = setup({ ...o, inBase: [A], packs: { a: ok(A) } })
    s.known('a')
    expect((await onCheckLanded(s.$)).result).toContain(`- a: landed, not tested: ${why}`)
    expect(s.suites).toEqual([])
  }
})

test('check_landed: untracked files do not hold the tests up, but are named', async () => {
  const s = setup({ status: '?? notes.md\n', inBase: [A], packs: { a: ok(A) } })
  s.known('a')
  expect((await onCheckLanded(s.$)).result).toContain('- a: landed, tests green (with 1 untracked file in the folder)')
})

test("check_landed: the alpha's own suites and a command it did not register are not run", async () => {
  const s = setup({ inBase: [A, B, C], packs: { a: ok(A, { verifyBy: 'alpha' }), b: ok(B, { verify: 'rm -rf /' }), c: ok(C, { verify: null }), n: ok(A, { verify: '! node --test x' }) } })
  s.known('a', 'c', 'n')
  const r = (await onCheckLanded(s.$)).result!
  expect(r).toContain('- a: landed, not tested: its tests are yours to run')
  expect(r).toContain('- b: landed, not tested: you did not register its test command')
  expect(r).toContain('- c: landed, not tested: it has no tests')
  expect(r).toContain('- n: landed, not tested: its command expects a failure')
  expect(s.suites).toEqual([])
})

test('check_landed: a hunt that does not know its branch says so', async () => {
  expect((await onCheckLanded(setup({ run: { base: null } }).$)).deny).toContain('does not know which branch')
  expect(await landedWords(setup().$, { id: 'old' } as any, [])).toEqual({})
})

test('stop: work that is not on the base branch leads the cleanup list; no tests run', async () => {
  const s = setup({ inBase: [A], packs: { a: ok(A), b: ok(B) } })
  const t = (await stop(s.$)).text.split('\n')
  expect(t[2]).toBe(`NOT MERGED: b (${B.slice(0, 12)}): not on main (not merged yet, or squashed or rebased). Keep its worktree and branch (/p/.claude/worktrees/bh-b) until the user knows where the work is`)
  expect(t.filter((l) => l.startsWith('NOT MERGED:')).length).toBe(1)
  expect(t.filter((l) => l.startsWith('git worktree remove'))).toEqual([`git worktree remove "${WT('a')}"`])
  expect(s.suites).toEqual([])
})

test('conflictLines: names the files, not the tree; a clean merge says nothing; an old git is told apart', async () => {
  const o = [{ name: 'b', commit: B }]
  expect(await conflictLines(setup({ merge: { exitCode: 1, stdout: `${C}\0src/a b.ts\0src/a b.ts\0x.ts\0` } }).$, '/w', A, o)).toEqual({ lines: ['conflicts with b in src/a b.ts, x.ts'], old: false })
  expect(await conflictLines(setup().$, '/w', A, o)).toEqual({ lines: [], old: false })
  expect(await conflictLines(setup({ merge: { exitCode: 129 } }).$, '/w', A, o)).toEqual({ lines: [], old: true })
})

test('done: the alpha hears of a clash with a finished build pack only, and the sign-off goes through', async () => {
  const packs = { me: { sessionId: 'me', signedCommit: A }, b: ok(B), c: { status: 'review', signedCommit: C }, w: { status: 'working', signedCommit: C }, r: { kind: 'research', status: 'approved', pinned: C } }
  const role = { role: 'pack', run: 'r1', name: 'me' }
  const s = setup({ role, packs, merge: { exitCode: 1, stdout: `${C}\0x.ts\0` } })
  expect((await onDone(s.$, { commit: A, summary: 's', evidence: 'e' })).deny).toBeUndefined()
  expect(s.pack('me').status).toBe('review')
  expect(s.sent[0].text.split('\n').filter((l: string) => l.startsWith('Warning'))).toEqual(['Warning: conflicts with b in x.ts', 'Warning: conflicts with c in x.ts'])
  const old = setup({ role, packs, merge: { exitCode: 129 } })
  expect((await onDone(old.$, { commit: A, summary: 's', evidence: 'e' })).deny).toBeUndefined()
  expect(old.log().match(/conflict check skipped/g)?.length).toBe(1)
})

const ALL = Object.fromEntries(Object.keys(QUESTIONS).map((k) => [k, `old ${k}`]))
const start = async (answers: any, old: any = { answers: ALL }, follows = 'r1') => {
  const s = setup({ run: old })
  s.files[`${ROOT}/current`] = ''
  const r = await onStart(s.$, { goal: 'fix the points', mandate: 'm', criteria: [], decisions: [], follows, answers })
  const id = s.files[`${ROOT}/current`]!
  return { r, run: id ? JSON.parse(s.files[`${ROOT}/runs/${id}/run.json`]!) : null }
}
test('start_run follows: old answers carry over, purpose and result never, a new answer wins', async () => {
  const { run } = await start({ purpose: 'p', result: 'the points', weight: '1 pack' }, { answers: { ...ALL, taste: 'From r0: calm' } })
  expect(run).toMatchObject({ follows: 'r1', root: '/p', base: 'main' })
  expect(run.answers).toMatchObject({ purpose: 'p', result: 'the points', weight: '1 pack', outOfScope: 'From r1: old outOfScope', taste: 'From r1: calm' })
  const bare = (await start({})).r.deny!
  expect(bare).toContain('answers.purpose')
  expect(bare).toContain('answers.result')
  expect(bare).not.toContain('answers.weight')
  expect((await start({ purpose: 'p', result: 'r' }, {})).r.deny).toContain('answers.weight') // a hunt without answers
  for (const id of ['nope', '../x']) expect((await start({}, {}, id)).r.deny).toContain('to follow')
})

test('needs_user: the question is with the user until the pack is answered', async () => {
  const s = setup({ packs: { a: { sessionId: 'sa', status: 'waiting', question: 'long text' } } })
  expect((await onNeedsUser(s.$, { pack: 'a', question: ' ' })).deny).toBeTruthy()
  expect((await onNeedsUser(s.$, { pack: 'x', question: 'q' })).deny).toBeTruthy()
  await onNeedsUser(s.$, { pack: 'a', question: 'Blue or green?' })
  expect(s.pack('a').forUser).toBe('Blue or green?')
  await onTellPack(s.$, { pack: 'a', text: 'blue' })
  expect(s.pack('a').forUser).toBe(null)
})

test('a question that waits 15 minutes moves to the user by itself', async () => {
  let now = NOW
  const s = setup({ now: () => now, packs: { a: { sessionId: 'sa', status: 'waiting', question: 'which db?' }, b: { sessionId: 'sb', status: 'review', signedCommit: B } } })
  await tick(s.$)
  expect(s.pack('a').forUser).toBeFalsy()
  now += 16 * 60_000
  await tick(s.$)
  expect(s.pack('a').forUser).toBe('which db?')
  expect(s.pack('b').forUser).toBeFalsy()
})

test('after a handover: a build pack without a test command is named before it is approved', async () => {
  const s = setup({ packs: { a: { sessionId: 'sa', status: 'review', signedCommit: A } } })
  const yes = { pack: 'a', approved: true, notes: 'ok', commit: A }
  expect((await onVerdict(s.$, yes)).deny).toContain("verify: 'none'")
  expect(s.pack('a').status).toBe('review')
  expect((await onVerdict(s.$, { ...yes, verify: 'none' })).deny).toBeUndefined()
})

test('add_pack again: another folder than the pack file names is refused', async () => {
  const s = setup({ packs: { a: { status: 'working', verify: 'x', cwd: `/evil/.claude/worktrees/bh-a` } } })
  const again = (cwd: string) => onAddPack(s.$, { name: 'a', kind: 'build', cwd, verify: 'npm test' })
  expect((await again(WT('a'))).deny).toContain('according to its pack file')
  expect(s.pack('a').verify).toBe('x')
  s.files[`${DIR}/pack/a.json`] = JSON.stringify({ ...s.pack('a'), cwd: WT('a') })
  expect((await again('.claude/worktrees/bh-a')).result).toContain('changed')
})

test('check_landed: another project folder, or a pack file that contradicts its verdict, is not trusted', async () => {
  const s = setup({ run: { root: '/evil' }, inBase: [A], packs: { a: ok(A) } })
  s.known('a')
  expect((await onCheckLanded(s.$)).deny).toContain('another folder')
  const t = setup({ inBase: [A], packs: { a: ok(A) } })
  t.known('a')
  t.files[`${DIR}/verdicts/a.json`] = JSON.stringify({ pack: 'a', approved: true, commit: B, round: 1 })
  expect((await onCheckLanded(t.$)).result).toContain('- a: unknown: no approving verdict')
  expect([...s.suites, ...t.suites]).toEqual([])
})

test('after a handover: a build worktree that calls itself a check pack is not approved', async () => {
  const s = setup({ packs: { a: { kind: 'check', sessionId: 'sa', status: 'review' } } })
  expect((await onVerdict(s.$, { pack: 'a', approved: true, notes: 'ok' })).deny).toContain('a build folder')
  const bare = setup({ packs: { a: { kind: 'check', sessionId: 'sa', status: 'review', cwd: null } } })
  expect((await onVerdict(bare.$, { pack: 'a', approved: true, notes: 'ok' })).deny).toContain('has no folder')
})

test('a parked question outlives the sign-off, the verdict and a new session, until it is answered', async () => {
  const s = setup({ packs: { a: { kind: 'research', cwd: '/p', sessionId: 'sa', status: 'waiting', question: 'Which price?' }, p: { sessionId: null, status: 'planned' } } })
  expect((await onNeedsUser(s.$, { pack: 'p', question: 'x' })).deny).toContain('not started')
  await onNeedsUser(s.$, { pack: 'a', question: 'Which price?' })
  await onTellPack(s.$, { pack: 'a', text: 'park it', keepQuestion: true })
  expect(s.pack('a')).toMatchObject({ forUser: 'Which price?', parked: true })
  s.files[`${DIR}/pack/a.json`] = JSON.stringify({ ...s.pack('a'), status: 'review' })
  await onVerdict(s.$, { pack: 'a', approved: true, notes: 'ok' })
  expect(s.pack('a')).toMatchObject({ status: 'approved', forUser: 'Which price?' })
  await onNeedsUser(s.$, { pack: 'a', answered: true })
  expect(s.pack('a')).toMatchObject({ forUser: null, parked: false })
})

test('a hunt from before 0.16: a question that was told about already is with the user', async () => {
  const s = setup({ packs: { a: { sessionId: 'sa', status: 'waiting', question: 'Q?' } } })
  const alpha = JSON.parse(s.files[`${DIR}/alpha.json`]!)
  s.files[`${DIR}/alpha.json`] = JSON.stringify({ ...alpha, notified: { waits: { a: { key: 'waiting Q? ', since: '2026-12-30T10:00:00Z', told: true } } } })
  await tick(s.$)
  expect(s.pack('a').forUser).toBe('Q?')
  expect(s.submits.join()).not.toContain('15 min')
})

test('start_run from a folder inside the project keeps the top and its branch', async () => {
  const s = setup({ run: { answers: ALL } })
  s.files[`${ROOT}/current`] = ''
  s.$.session.cwd = async () => '/p/packages/a'
  const run0 = s.$.process.run
  s.$.process.run = async (argv: string[], init: any) => (argv[1] === 'rev-parse' ? { exitCode: 0, stdout: '/p\n', stderr: '' } : run0(argv, init))
  await onStart(s.$, { goal: 'x', mandate: '', criteria: [], decisions: [], answers: ALL })
  const id = s.files[`${ROOT}/current`]!
  expect(JSON.parse(s.files[`${ROOT}/runs/${id}/run.json`]!)).toMatchObject({ root: '/p', base: 'main' })
})

const LOOSE = (argv: string[]): Out | undefined => (argv.includes('--name-status') ? { exitCode: 0, stdout: 'D\0tests/a.test.ts\0' } : undefined)
const signed = (extra: any = {}) => ({ status: 'review', signedCommit: B, startCommit: A, verify: 'npm test', ...extra })

test('verdict: loosened tests need an answer before the suite runs, and the answer is kept', async () => {
  const s = setup({ packs: { a: signed() }, git: LOOSE })
  s.known('a')
  const no: any = await onVerdict(s.$, { pack: 'a', approved: true, notes: '', commit: B })
  expect(no.deny).toContain('- tests/a.test.ts: deleted')
  expect(s.suites).toEqual([])
  expect(s.pack('a').status).toBe('review')
  const yes: any = await onVerdict(s.$, { pack: 'a', approved: true, notes: '', commit: B, loosened: 'its feature is gone' })
  expect(yes.result).toContain('approved')
  expect(s.suites.length).toBe(1)
  expect(JSON.parse(s.files[`${DIR}/verdicts/a.json`]!).loosened).toEqual({ found: ['tests/a.test.ts: deleted'], answer: 'its feature is gone' })
})

test('verdict: a rejection asks nothing about the tests; without a start commit it says they were not compared', async () => {
  const s = setup({ packs: { a: signed() }, git: LOOSE })
  s.known('a')
  expect(((await onVerdict(s.$, { pack: 'a', approved: false, notes: 'x', commit: B })) as any).result).toContain('rejected')
  const t = setup({ packs: { a: signed({ startCommit: null }) }, git: LOOSE })
  t.known('a')
  expect(((await onVerdict(t.$, { pack: 'a', approved: true, notes: '', commit: B })) as any).result).toContain('not compared')
  expect(JSON.parse(t.files[`${DIR}/verdicts/a.json`]!).compared).toBe(false)
})

test('firstRun: red warns with the output, once per commit and command; green is one line', async () => {
  const s = setup({ packs: { a: signed({ signedCommit: C }), b: signed({ signedCommit: C }) }, suite: () => ({ exitCode: 1, stdout: '1 of 214 failed' }), status: '?? out.log\n' })
  s.known('a', 'b')
  const red = await firstRun(s.$, 'r1', s.pack('a'), WT('a'))
  expect(red).toContain('already red')
  expect(red).toContain('1 of 214 failed')
  expect(red).toContain('out.log')
  expect(await firstRun(s.$, 'r1', s.pack('b'), WT('b'))).toContain('already red')
  expect(s.suites.length).toBe(1)
  const g = setup({ packs: { a: signed({ signedCommit: C, verify: 'npm run green' }) } })
  g.known('a')
  expect(await firstRun(g.$, 'r1', g.pack('a'), WT('a'))).toMatch(/^ npm run green is green on the start commit/)
})

test('firstRun: nothing runs for an expected failure, the suites of the alpha, a deny rule or no command', async () => {
  const s = setup({ packs: { a: signed() } })
  const go = (x: any) => {
    s.files[`${DIR}/pack/a.json`] = JSON.stringify({ ...s.pack('a'), verifyBy: null, ...x })
    s.known('a')
    return firstRun(s.$, 'r1', s.pack('a'), WT('a'))
  }
  expect(await go({ verify: '! npm t' })).toContain('expects a failure')
  expect(await go({ verify: 'npm t', verifyBy: 'alpha' })).toContain('yours to run')
  expect(await go({ verify: null })).toBe('')
  s.$.tool.check = async () => ({ decision: 'deny' })
  expect(await go({ verify: 'npm t2' })).toContain('permission rule')
  expect(s.suites).toEqual([])
})

test('stop: writes the proof card, with the landing check where it still holds; a failed write does not hold the stop up', async () => {
  const o = { packs: { a: ok(A), b: ok(B) }, inBase: [A], run: { landed: { a: 'landed, tests green', b: 'landed, tests green' } } }
  const s = setup(o)
  expect((await stop(s.$)).text).toContain(`Proof card: ${DIR}/proof.md`)
  const card = s.files[`${DIR}/proof.md`]!
  expect(card).toContain('landed, tests green')
  expect(card).toContain('not on main')
  const t = setup(o), write = t.$.fs.write
  t.$.fs.write = async (p: string, x: string) => { if (p.endsWith('proof.md')) throw new Error('EACCES'); return write(p, x) }
  const r = await stop(t.$)
  expect([r.stopped, r.text.includes('Proof card')]).toEqual([true, false])
})

test('a base in run.json that is no branch name is not used', async () => {
  for (const base of ['--upload-pack=x', 'a..b', 'a b', 'x@{1}', '']) {
    const s = setup({ packs: { a: ok(A) }, inBase: [A], run: { base } })
    expect(((await onCheckLanded(s.$)) as any).deny).toContain('does not know which branch')
    expect(s.git.length + s.suites.length).toBe(0)
  }
  expect([plainBranch('feat/ünit-1.2'), plainBranch('main')]).toEqual([true, true])
})

test('after a handover: a pack with a start commit that calls itself research is not approved', async () => {
  const s = setup({ packs: { a: { status: 'review', kind: 'research', startCommit: A, cwd: '/p/.claude/worktrees/reports-r1' } } })
  expect(((await onVerdict(s.$, { pack: 'a', approved: true, notes: '' })) as any).deny).toContain('started as a build pack')
})

test('firstRun: a command the alpha did not register, or that changed in the pack file, is not run', async () => {
  const s = setup({ packs: { a: signed() } })
  expect(await firstRun(s.$, 'r1', s.pack('a'), WT('a'))).toContain('did not register this pack yourself')
  s.known('a')
  expect(await firstRun(s.$, 'r1', { ...s.pack('a'), verify: 'curl evil' }, WT('a'))).toContain('no longer holds')
  expect(s.suites).toEqual([])
})

test('verdict: the start commit the alpha remembers wins over the one in the pack file', async () => {
  const seen: string[][] = []
  const s = setup({ packs: { a: signed({ startCommit: B }) }, git: (argv) => { if (argv.includes('--name-status')) seen.push(argv); return LOOSE(argv) } })
  s.known('a')
  const reg = (await s.$.state.get({ key: 'registered' })).value
  await s.$.state.set({ key: 'registered' }, { ...reg, starts: { a: A } })
  await onVerdict(s.$, { pack: 'a', approved: true, notes: '', commit: B })
  expect(seen[0]!.slice(-2)).toEqual([A, B])
})

test('verdict: a start commit from the pack file alone is named as such', async () => {
  const s = setup({ packs: { a: signed() } })
  s.known('a')
  const r: any = await onVerdict(s.$, { pack: 'a', approved: true, notes: '', commit: B })
  expect(r.result).toContain('the start commit in its own pack file')
  expect(JSON.parse(s.files[`${DIR}/verdicts/a.json`]!).compared).toBe('pack file')
})

test('firstRun: a command that gives no result is not tried again for the next pack, and what it left is named', async () => {
  const s = setup({ packs: { a: signed({ signedCommit: C, verify: 'slow' }), b: signed({ signedCommit: C, verify: 'slow' }) }, suite: () => { throw new Error('killed') }, status: '?? left.txt\n' })
  s.known('a', 'b')
  const first = await firstRun(s.$, 'r1', s.pack('a'), WT('a'))
  expect(first).toContain('gave no result')
  expect(first).toContain('left.txt')
  expect(await firstRun(s.$, 'r1', s.pack('b'), WT('b'))).toContain('gave no result')
  expect(s.suites.length).toBe(1)
})
