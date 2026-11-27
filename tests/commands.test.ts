import { test, expect } from 'claude-code/testing'
import { join, done, status, stop, slug } from '../hooks/lib/commands'
import { newPack } from '../hooks/lib/runs'

// In-memory `$` like pack.test.ts; the join/stop paths also need command-side nouns.
const ROOT = '/h/.claude/watchdog'
const DIR = `${ROOT}/runs/r1`
const NOW = Date.parse('2026-11-27T12:00:00Z')
const setup = (o: { run?: boolean; role?: any; cwd?: string; packs?: Record<string, any> } = {}) => {
  const files: Record<string, string> = {}
  if (o.run !== false) {
    files[`${ROOT}/current`] = 'r1'
    files[`${DIR}/run.json`] = JSON.stringify({ id: 'r1', goal: 'g' })
    files[`${DIR}/alpha.json`] = JSON.stringify({ sessionName: 'alpha-1', heartbeat: new Date(NOW).toISOString(), contextPct: null, usage: { fiveHour: 62, week: null, resetsAt: null }, paused: null })
  }
  for (const [n, p] of Object.entries(o.packs ?? {})) files[`${DIR}/pack/${n}.json`] = JSON.stringify({ ...newPack(n), ...p })
  const sent: any[] = []
  const registered: string[] = []
  let st: any = o.role
  const $ = {
    fs: {
      read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string },
      write: async (p: string, t: string) => { files[p] = t },
      list: async (d?: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1) })),
    },
    env: { get: async (n: string) => (n === 'USERPROFILE' ? '/h' : undefined) },
    state: { get: async () => ({ value: st }), set: async (r: any, v: any) => { if (r.key === 'role') st = v } },
    clock: { now: async () => NOW, every: () => ({ cancel() {} }) },
    tool: { register: async (t: any) => { registered.push(t.name) } },
    ui: { open: async () => ({}) },
    session: { id: async () => 'sid-me', cwd: async () => o.cwd ?? '/w/proj', send: async (a: any) => { sent.push(a) }, usage: async () => ({ rateLimits: [], context: { window: 1 } }) },
  }
  return { $, files, sent, registered, role: () => st }
}

test('join without a run says so', async () => {
  expect((await join(setup({ run: false }).$, '')).text).toBe('No watchdog run is active.')
})

test('join: folder name becomes a slug; role, pack file, tools and message', async () => {
  const s = setup({ cwd: ['C:', 'work', 'My App!'].join(String.fromCharCode(92)) })
  const r = await join(s.$, '')
  expect(r.text).toContain('as my-app')
  expect(s.role()).toEqual({ role: 'pack', run: 'r1', name: 'my-app' })
  expect(JSON.parse(s.files[`${DIR}/pack/my-app.json`] as string).sessionId).toBe('sid-me')
  expect(s.registered).toEqual(['ask_alpha', 'done'])
  expect(s.sent[0]?.text).toMatch(/^\[watchdog\] my-app joined from .*My App!\. Send it a brief\.$/)
  expect(s.sent[0]?.to).toEqual({ sessionId: 'alpha-1' })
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
  expect((await status(s.$)).text).toBe('2 pack · 1 needs you · 5h 62% · week –\na: stuck\nb: in review')
  expect((await status(setup({ run: false }).$)).text).toBe('No watchdog run is active.')
})

test('done: a pack signs off; a plain session is told no', async () => {
  const s = setup({ role: { role: 'pack', run: 'r1', name: 'a' }, packs: { a: {} } })
  expect((await done(s.$, 'all good')).text).toContain('Signed off')
  expect(JSON.parse(s.files[`${DIR}/pack/a.json`] as string).status).toBe('review')
  expect((await done(setup().$, '')).text).toBe('watchdog: not a pack session.')
})

test('stop: only the alpha; packs are told by sessionId, run cleared, role none', async () => {
  const pack = setup({ role: { role: 'pack', run: 'r1', name: 'a' } })
  expect((await stop(pack.$)).text).toBe('Only the alpha can stop the run.')
  const s = setup({ role: { role: 'alpha', run: 'r1', name: null }, packs: { a: { sessionId: 'sa' }, b: {} } })
  await stop(s.$)
  expect(s.files[`${ROOT}/current`]).toBe('')
  expect(s.sent).toEqual([{ to: { sessionId: 'sa' }, text: '[watchdog] the run has ended. You are released.' }])
  expect(s.role().role).toBe('none')
  expect(JSON.parse(s.files[`${DIR}/alpha.json`] as string).heartbeat).toBe(new Date(0).toISOString())
})

test('I10: any session can stop a run whose alpha is gone; not while the alpha lives', async () => {
  const s = setup({ role: { role: 'pack', run: 'r1', name: 'a' }, packs: { a: { sessionId: 'sa' } } })
  s.files[DIR + '/alpha.json'] = JSON.stringify({ sessionName: 'alpha-1', heartbeat: new Date(NOW - 600_000).toISOString(), usage: {}, paused: null })
  expect((await stop(s.$)).text).toContain('Run r1 ended')
  expect(s.files[ROOT + '/current']).toBe('')
})
