import { test, expect } from 'claude-code/testing'
import { join, done, status, stop, slug } from '../hooks/lib/commands'
import { newPack } from '../hooks/lib/runs'
import { onStart, onResume } from '../hooks/lib/alpha'
import { openPanes } from '../hooks/lib/panes'

// In-memory `$` like pack.test.ts; the join/stop paths also need command-side nouns.
const ROOT = '/h/.claude/bloodhound'
const DIR = `${ROOT}/runs/r1`
const NOW = Date.parse('2026-11-27T12:00:00Z')
const setup = (o: { alphaName?: string; run?: boolean; role?: any; cwd?: string; packs?: Record<string, any>; limits?: any; stops?: string[] } = {}) => {
  const files: Record<string, string> = {}
  if (o.run !== false) {
    files[`${ROOT}/current`] = 'r1'
    files[`${DIR}/run.json`] = JSON.stringify({ id: 'r1', goal: 'g', limits: o.limits })
    files[`${DIR}/alpha.json`] = JSON.stringify({ sessionName: o.alphaName ?? 'alpha-1', heartbeat: new Date(NOW).toISOString(), contextPct: null, usage: { fiveHour: 62, week: null, resetsAt: null }, paused: null })
  }
  for (const [n, p] of Object.entries(o.packs ?? {})) files[`${DIR}/pack/${n}.json`] = JSON.stringify({ ...newPack(n), ...p })
  const sent: any[] = []
  const registered: string[] = []
  let st: any = o.role
  let view: any = 'unset'
  const closed: any[] = []
  const cancel = { n: 0 }
  const runs: string[][] = []
  const $ = {
    // `claude stop <short id>` succeeds for the ids in o.stops; everything else fails.
    process: { run: async (argv: string[]) => { runs.push(argv); return { exitCode: argv[1] === 'stop' && (o.stops ?? []).includes(argv[2] as string) ? 0 : 1, stdout: '', stderr: '' } } },
    fs: {
      read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string },
      write: async (p: string, t: string) => { files[p] = t },
      list: async (d?: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1) })),
    },
    env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
    state: { get: async () => ({ value: st }), set: async (r: any, v: any) => { if (r.key === 'role') st = v; if (r.key === 'view') view = v } },
    clock: { now: async () => NOW, every: () => ({ cancel() { cancel.n++ } }) },
    tool: { register: async (t: any) => { registered.push(t.name) } },
    ui: { open: async () => ({}), close: async (a: any) => { closed.push(a) } },
    session: { id: async () => 'sid-me', cwd: async () => o.cwd ?? '/w/proj', send: async (a: any) => { sent.push(a) }, usage: async () => ({ rateLimits: [], context: { window: 1 } }) },
  }
  return { $, files, sent, registered, role: () => st, view: () => view, closed, cancel, runs }
}

test('join without a run says so', async () => {
  expect((await join(setup({ run: false }).$, '')).text).toBe('No bloodhound hunt is active.')
})

test('join: folder name becomes a slug; role, pack file, tools and message', async () => {
  const s = setup({ cwd: ['C:', 'work', 'My App!'].join(String.fromCharCode(92)) })
  const r = await join(s.$, '')
  expect(r.text).toContain('as my-app')
  expect(s.role()).toEqual({ role: 'pack', run: 'r1', name: 'my-app' })
  expect(JSON.parse(s.files[`${DIR}/pack/my-app.json`] as string).sessionId).toBe('sid-me')
  expect(s.registered).toEqual(['ask_alpha', 'done', 'checkpoint', 'baseline', 'handover'])
  expect(s.sent[0]?.text).toMatch(/^\[bloodhound\] my-app joined from .*My App!\. Send it a brief\.$/)
  expect(s.sent[0]?.to).toEqual({ sessionId: 'alpha-1' })
})

test('join: the session folder becomes the pack cwd unless the pack file has one', async () => {
  const s = setup({ cwd: '/w/proj' })
  await join(s.$, 'fresh')
  expect(JSON.parse(s.files[`${DIR}/pack/fresh.json`] as string).cwd).toBe('/w/proj')
  const reg = setup({ cwd: '/w/other', packs: { dish: { cwd: '/w/reg' } } })
  await join(reg.$, 'dish')
  expect(JSON.parse(reg.files[`${DIR}/pack/dish.json`] as string).cwd).toBe('/w/reg')
})

test('join: bad argument is sluggified, an empty slug is rejected, traversal never reaches a path', async () => {
  expect(slug('../x')).toBe('x')
  expect(slug('!!!')).toBe('')
  const s = setup()
  await join(s.$, '../evil')
  expect(Object.keys(s.files).every((f) => !f.includes('..'))).toBe(true)
  const e = setup({ cwd: '/' })
  expect((await join(e.$, '  ')).text).toContain('Give the pack a name')
  expect(e.role()).toBeUndefined()
})

test('status: summary line plus one line per pack', async () => {
  const s = setup({ role: { role: 'alpha', run: 'r1', name: null }, packs: { a: { status: 'stuck' }, b: { status: 'review' } } })
  expect((await status(s.$)).text).toBe('2 packs · 1 needs you · 5h 62% · week –\na: stuck\nb: in review')
  expect((await status(setup({ run: false }).$)).text).toBe('No bloodhound hunt is active.')
})

test('done: a pack signs off; a plain session is told no', async () => {
  const s = setup({ role: { role: 'pack', run: 'r1', name: 'a' }, packs: { a: {} } })
  expect((await done(s.$, 'all good')).text).toContain('Signed off')
  expect(JSON.parse(s.files[`${DIR}/pack/a.json`] as string).status).toBe('review')
  expect((await done(setup().$, '')).text).toBe('bloodhound: not a pack session.')
  // the user names no commit: the one the folder is on is signed off, with the same checks
  const w = setup({ role: { role: 'pack', run: 'r1', name: 'a' }, packs: { a: { cwd: '/w' } } })
  w.files['/w/.git/HEAD'] = 'a'.repeat(40)
  let status = ' M a.ts'
  Object.assign(w.$, { process: { run: async () => ({ exitCode: 0, stdout: status, stderr: '' }) } })
  expect((await done(w.$, '')).text).toContain('uncommitted work')
  status = ''
  expect((await done(w.$, '')).text).toContain('Signed off')
  expect(JSON.parse(w.files[`${DIR}/pack/a.json`] as string).signedCommit).toBe('a'.repeat(40))
})

test('stop: only the alpha; packs are told by sessionId, run cleared, role none', async () => {
  const pack = setup({ role: { role: 'pack', run: 'r1', name: 'a' } })
  expect((await stop(pack.$)).text).toBe('Only the alpha can stop the hunt.')
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null }, packs: { a: { sessionId: 'sa' }, b: {} } })
  await stop(s.$)
  expect(s.files[`${ROOT}/current`]).toBe('')
  expect(s.sent).toEqual([{ to: { sessionId: 'sa' }, text: '[bloodhound] the hunt has ended. You are released.' }])
  expect(s.role().role).toBe('none')
  expect(JSON.parse(s.files[`${DIR}/alpha.json`] as string).heartbeat).toBe(new Date(0).toISOString())
})

test('stop closes the panes and logs the stop', async () => {
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null } })
  await openPanes(s.$)
  await stop(s.$)
  expect(s.view()).toBe(null)
  expect(s.cancel.n).toBe(1)
  expect(s.closed).toEqual([{ id: 'bloodhound-alpha' }, { id: 'bloodhound-pack' }])
  expect(s.files[`${DIR}/log.md`]).toBe(`${new Date(NOW).toISOString()} run stopped
`)
})

test('stop lists cleanup', async () => {
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null }, packs: { a: { sessionId: 'sa', cwd: '/w/a' }, r: { kind: 'research', cwd: '/w/r' }, b: { cwd: null, oldSessions: ['so'] } } })
  const lines = (await stop(s.$)).text.split('\n')
  expect(lines[0]).toBe('Hunt r1 ended. 3 packs released.')
  expect(lines.slice(1)).toEqual(['Clean up:', 'git worktree remove "/w/a"', 'git branch --list "bloodhound/*" (the branch of a could not be read)', 'session sa (a)', 'session so (b)', 'check git worktree list for worktrees claude --bg made', 'Proof card: /h/.claude/bloodhound/runs/r1/proof.md (private names possible: read it before sharing).'])
})

test('stop: stops every pack session itself and names the branch the worktree really has', async () => {
  const A = 'aaaaaaaa-1111-2222-3333-444444444444', O = 'bbbbbbbb-1111-2222-3333-444444444444', C = 'cccccccc-1111-2222-3333-444444444444'
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null }, stops: ['aaaaaaaa', 'bbbbbbbb'], packs: { a: { sessionId: A, oldSessions: [O], cwd: '/w/.claude/worktrees/bh-a' }, c: { kind: 'research', sessionId: C, cwd: '/w' } } })
  // run 20261218-0605: the alpha used a short run id in the branch name
  s.files['/w/.claude/worktrees/bh-a/.git'] = 'gitdir: /w/.git/worktrees/bh-a'
  s.files['/w/.git/worktrees/bh-a/HEAD'] = 'ref: refs/heads/bloodhound/20261218-0605/a\n'
  const lines = (await stop(s.$)).text.split('\n')
  expect(s.runs.filter((r) => r[1] === 'stop').map((r) => r[2])).toEqual(['bbbbbbbb', 'aaaaaaaa', 'cccccccc'])
  expect(lines).toContain('git branch -d bloodhound/20261218-0605/a')
  expect(lines).toContain('if git refuses bloodhound/20261218-0605/a as not merged: ask the user before deleting it')
  expect(lines.some((l) => /-D/.test(l))).toBe(false)
  // only the session that would not stop is left to the alpha
  expect(lines.filter((l) => l.startsWith('session '))).toEqual([`session ${C} (c): claude stop cccccccc`])
})

test('stop lists the shared report worktree once, and only this hunt\'s own', async () => {
  const wt = '/w/.claude/worktrees/reports-r1'
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null }, packs: {
    a: { kind: 'check', cwd: wt }, b: { kind: 'research', cwd: `${wt}/` }, win: { kind: 'check', cwd: 'C:\\w\\.claude\\worktrees\\reports-r1' },
    other: { kind: 'check', cwd: '/w/.claude/worktrees/reports-r2' }, root: { kind: 'check', cwd: '/w' }, odd: { kind: 'research', cwd: '/$(x)/.claude/worktrees/reports-r1' } } })
  const lines = (await stop(s.$)).text.split('\n').filter((l) => l.includes('reports-'))
  expect(lines).toEqual([wt, 'C:\\w\\.claude\\worktrees\\reports-r1'].map((w) => `move every report out of "${w}" into the project first, also unapproved or git-ignored ones (git deletes ignored files silently; overwrite nothing), then: git worktree remove "${w}"`))
})

test('stop: no cleanup line for a cwd a shell would expand', async () => {
  const bad = ['/w/"x', "/w/'x", '/w/$HOME', '/w/`x`', '/w/x\ny', '/w/x;y']
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null }, packs: Object.fromEntries([...bad.map((cwd, i) => [`p${i}`, { cwd }]), ['ok', { cwd: 'C:\\w x\\a' }]]) })
  const text = (await stop(s.$)).text
  expect(text.split('\n').filter((l) => l.startsWith('git worktree remove'))).toEqual(['git worktree remove "C:\\w x\\a"'])
})

test('stop: the old alpha of an earlier run does not stop the current run; a new run survives the stop', async () => {
  const s = setup({ role: { role: 'alpha', run: 'r0', name: null }, packs: { a: { sessionId: 'sa' } } })
  s.files[`${ROOT}/runs/r0/alpha.json`] = JSON.stringify({ sessionName: 'sid-me', heartbeat: new Date(NOW).toISOString(), usage: {}, paused: null })
  expect((await stop(s.$)).text).toBe('Only the alpha can stop the hunt.')
  expect(s.files[`${ROOT}/current`]).toBe('r1')
  // the run is replaced while stop works: only the run that was stopped is cleared
  const t = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null } })
  const write = t.$.fs.write
  t.$.fs.write = async (p: string, x: string) => { await write(p, x); if (p.endsWith('/r1/alpha.json')) t.files[`${ROOT}/current`] = 'r2' }
  await stop(t.$)
  expect(t.files[`${ROOT}/current`]).toBe('r2')
})

test('stop: an old alpha (alpha.json names another, live session) cannot stop the run', async () => {
  const s = setup({ role: { role: 'alpha', run: 'r1', name: null }, packs: { a: { sessionId: 'sa' } } })
  expect((await stop(s.$)).text).toBe('Only the alpha can stop the hunt.')
  expect(s.files[`${ROOT}/current`]).toBe('r1')
})

test('I10: any session can stop a run whose alpha is gone; not while the alpha lives', async () => {
  const s = setup({ role: { role: 'pack', run: 'r1', name: 'a' }, packs: { a: { sessionId: 'sa' } } })
  s.files[DIR + '/alpha.json'] = JSON.stringify({ sessionName: 'alpha-1', heartbeat: new Date(NOW - 600_000).toISOString(), usage: {}, paused: null })
  expect((await stop(s.$)).text).toContain("Hunt r1 ended")
  expect(s.files[ROOT + '/current']).toBe('')
})

test('stop from a pack session leaves it retired, so it can never become an alpha', async () => {
  const s = setup({ role: { role: 'pack', run: 'r1', name: 'a' }, packs: { a: { sessionId: 'sa' } } })
  s.files[DIR + '/alpha.json'] = JSON.stringify({ sessionName: 'alpha-1', heartbeat: new Date(NOW - 600_000).toISOString(), usage: {}, paused: null })
  await stop(s.$)
  expect(s.role()).toEqual({ role: 'retired', run: null, name: null })
  const denied = 'bloodhound: a pack session cannot become the alpha.'
  expect((await onStart(s.$, { goal: 'g' })).deny).toBe(denied)
  expect((await onResume(s.$, { id: 'r1' })).deny).toBe(denied)
})

test('join merges into a registered pack file instead of overwriting it', async () => {
  const reg = { kind: 'research', fields: ['price'], report: 'docs/a.md', status: 'planned', baseline: { command: 'x', summary: 'y', at: 'z' }, rejections: 2, pinned: 'abc' }
  const s = setup({ packs: { dish: reg } })
  await join(s.$, 'dish')
  expect(JSON.parse(s.files[`${DIR}/pack/dish.json`] as string)).toMatchObject({ ...reg, status: 'working', sessionId: 'sid-me' })
})

test('stop judges the alpha by the run limits', async () => {
  const old = (limits?: any) => {
    const s = setup({ role: { role: 'pack', run: 'r1', name: 'a' }, packs: { a: {} }, limits })
    s.files[DIR + '/alpha.json'] = JSON.stringify({ sessionName: 'alpha-1', heartbeat: new Date(NOW - 100_000).toISOString(), usage: {}, paused: null })
    return s
  }
  expect((await stop(old().$)).text).toBe('Only the alpha can stop the hunt.') // 100 s is inside the default 180 s
  expect((await stop(old({ aliveMs: 90_000 }).$)).text).toContain("Hunt r1 ended")
})

test('stop with a note writes one log line with the note', async () => {
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null } })
  await stop(s.$, 'asked from bloodhound-desk')
  expect(s.files[`${DIR}/log.md`]).toBe(`${new Date(NOW).toISOString()} run stopped (asked from bloodhound-desk)\n`)
})

const stopCost = async (usage: () => Promise<any>, alphaName = 'sid-me') => {
  const s = setup({ alphaName, role: alphaName === 'sid-me' ? { role: 'alpha', run: 'r1', name: null } : undefined })
  const a = JSON.parse(s.files[`${DIR}/alpha.json`] as string)
  s.files[`${DIR}/alpha.json`] = JSON.stringify({ ...a, heartbeat: new Date(alphaName === 'sid-me' ? NOW : NOW - 600_000).toISOString(), cost: { usd: 1, before: 2, session: alphaName } })
  s.$.session.usage = usage
  expect((await stop(s.$)).stopped).toBe(true)
  return JSON.parse(s.files[`${DIR}/alpha.json`] as string).cost
}

test("stop saves the alpha's cost since its last tick", async () => {
  expect(await stopCost(async () => ({ cost: { usd: 1.5 } }))).toEqual({ usd: 1.5, before: 2, session: 'sid-me' })
})

test('stop without a cost reading keeps the last known cost', async () => {
  const last = { usd: 1, before: 2, session: 'sid-me' }
  expect(await stopCost(async () => ({ rateLimits: [] }))).toEqual(last)
  expect(await stopCost(async () => { throw new Error('no usage') })).toEqual(last)
})

test('stop by another session (the alpha is gone) does not add its own cost', async () => {
  expect(await stopCost(async () => ({ cost: { usd: 9 } }), 'alpha-1')).toEqual({ usd: 1, before: 2, session: 'alpha-1' })
})

test('stop: never stops the session that calls it, and never names a user branch for -D', async () => {
  const ME = 'deadbeef-0000-1111-2222-333333333333', P = 'aaaaaaaa-1111-2222-3333-444444444444'
  const s = setup({ alphaName: 'sid-me', role: { role: 'alpha', run: 'r1', name: null }, stops: ['aaaaaaaa', 'deadbeef'], packs: { a: { sessionId: P, cwd: '/w/.claude/worktrees/bh-a' }, b: { sessionId: ME } } })
  Object.assign(s.$.session, { id: async () => ME })
  s.files[`${DIR}/alpha.json`] = JSON.stringify({ sessionName: ME, heartbeat: new Date(NOW).toISOString(), usage: {}, paused: null })
  s.files['/w/.claude/worktrees/bh-a/.git'] = 'gitdir: /w/.git/worktrees/bh-a'
  s.files['/w/.git/worktrees/bh-a/HEAD'] = 'ref: refs/heads/feature-x'
  const lines = (await stop(s.$)).text.split('\n')
  expect(s.runs.filter((r) => r[1] === 'stop').map((r) => r[2])).toEqual(['aaaaaaaa'])
  expect(lines).toContain(`session ${ME} (b)`)
  expect(lines.some((l) => l.includes('branch -D'))).toBe(false)
  expect(lines).toContain('a is on branch feature-x, not a bloodhound branch: ask the user before deleting it')
})
