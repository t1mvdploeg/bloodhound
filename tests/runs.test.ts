import { test, expect } from 'claude-code/testing'
import { appendLog, LOG_MAX, modifyJson, readJson, writeJson, listPacks, newPack, readPack, writePack, runDir, readVerdict, writeVerdict, limitsFor, slug, cleanLimits, readKennel, modelsFor } from '../hooks/lib/runs'
import { getRole, setRole } from '../hooks/lib/role'
import { LIMITS } from '../hooks/lib/types'

// The test `$` has no fs, env or state noun (only the hooks' environment does), and `on('fs.read')`
// answers nothing, so these tests hand the functions a small in-memory `$`. The lib types are loose for this.
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const fake = (files: Record<string, string> = {}, env: Record<string, string> = {}, state: { v?: unknown } = {}, sizes: Record<string, number> = {}, unreadable: string[] = []) => {
  const writes: string[] = []
  const $ = {
    fs: {
      read: async (p: string) => { if (unreadable.includes(p) || !(p in files)) throw new Error('ENOENT'); return files[p] as string },
      write: async (p: string, t: string) => { writes.push(p); files[p] = t },
      stat: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return { kind: 'file', size: sizes[p] ?? files[p]!.length } },
      list: async (d?: string) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => ({ name: base(p) })),
    },
    env: { get: async (n: string) => env[n] },
    state: { get: async () => ({ value: state.v }), set: async (_: unknown, v: unknown) => { state.v = v } },
  }
  return { $, files, writes }
}

test('readJson: missing or broken file gives null', async () => {
  const { $ } = fake({ '/a.json': '{kapot', '/b.json': '{"x":1}' })
  expect(await readJson($, '/none.json')).toBe(null)
  expect(await readJson($, '/a.json')).toBe(null)
  expect(await readJson($, '/b.json')).toEqual({ x: 1 })
})

test('readJson falls back to the tmp copy', async () => {
  const { $ } = fake({ '/a.json.tmp': '{"x":2}', '/b.json': '{kapot', '/b.json.tmp': '{"x":3}', '/c.json': '{"x":1}', '/c.json.tmp': '{"x":9}' })
  expect(await readJson($, '/a.json')).toEqual({ x: 2 })
  expect(await readJson($, '/b.json')).toEqual({ x: 3 })
  expect(await readJson($, '/c.json')).toEqual({ x: 1 })
})

test('writeJson writes the tmp file first', async () => {
  const { $, files, writes } = fake()
  await writeJson($, '/x.json', { a: 1 })
  expect(writes[0]).toBe('/x.json.tmp')
  expect(JSON.parse(files['/x.json'] as string)).toEqual({ a: 1 })
})

test('listPacks skips a broken file', async () => {
  const dir = '/home/.claude/bloodhound/runs/r1/pack'
  const { $ } = fake({ [`${dir}/a.json`]: JSON.stringify(newPack('a')), [`${dir}/b.json`]: '{kapot' }, { USERPROFILE: '/home' })
  expect((await listPacks($, 'r1')).map((p) => p.name)).toEqual(['a'])
})

test('getRole: none, env, and state wins over env', async () => {
  expect(await getRole(fake().$)).toEqual({ role: 'none', run: null, name: null })
  const env = { BLOODHOUND_ROLE: 'pack' }
  const f = fake({}, env)
  expect((await getRole(f.$)).role).toBe('pack')
  await setRole(f.$, { role: 'alpha', run: 'r1', name: null })
  expect(await getRole(f.$)).toEqual({ role: 'alpha', run: 'r1', name: null })
})

test('run ids and pack names are validated before they become paths', async () => {
  const { $, writes } = fake({}, { USERPROFILE: '/h' })
  await expect(runDir($, '../x')).rejects.toThrow()
  await expect(readPack($, 'r1', '../x')).rejects.toThrow()
  await expect(writePack($, 'r1', newPack('../x'))).rejects.toThrow()
  await expect(readPack($, 'a/b', 'p')).rejects.toThrow()
  await writePack($, 'r1', newPack('ok_1'))
  expect(writes.every((w) => w.includes('/pack/ok_1.json'))).toBe(true)
  expect((await readPack($, 'r1', 'ok_1'))?.name).toBe('ok_1')
})

test('limitsFor merges run limits', async () => {
  expect(limitsFor(null)).toEqual(LIMITS)
  expect(limitsFor({ limits: { silentMin: 5 } } as any)).toEqual({ ...LIMITS, silentMin: 5 })
  expect(LIMITS).toMatchObject({ packHandoverAt: 40, silentMin: 30, maxRejections: 3 })
})

test('verdict file: round trip under verdicts/<pack>.json; missing gives null', async () => {
  const { $, files } = fake({}, { USERPROFILE: '/h' })
  expect(await readVerdict($, 'r1', 'p')).toBe(null)
  const v = { pack: 'p', approved: true, notes: 'n', commit: 'abc', piece: null, at: 'T', round: 1 }
  await writeVerdict($, 'r1', v)
  expect(JSON.parse(files['/h/.claude/bloodhound/runs/r1/verdicts/p.json'] as string)).toEqual(v)
  expect(await readVerdict($, 'r1', 'p')).toEqual(v)
  await expect(writeVerdict($, 'r1', { ...v, pack: '../x' })).rejects.toThrow()
})

test('newPack: build defaults and extra', async () => {
  expect(newPack('a')).toMatchObject({ kind: 'build', cwd: null, dependsOn: [], fields: [], report: null, baseline: null, pinned: null, rejections: 0, status: 'working' })
  expect(newPack('a', { kind: 'research', status: 'planned' })).toMatchObject({ kind: 'research', status: 'planned' })
})

test('slug: lowercase words, cut at max without a trailing dash', () => {
  expect(slug('Build the Thing, now!', 40)).toBe('build-the-thing-now')
  expect(slug('abc def', 4)).toBe('abc')
  expect(slug('!!!', 24)).toBe('')
})

test('cleanLimits keeps known in-bound numbers', () => {
  expect(cleanLimits({ maxPack: 6, maxPups: 8 })).toEqual({ maxPack: 6, maxPups: 8 })
})

test('cleanLimits drops bad values', () => {
  expect(cleanLimits({ maxPack: 0, maxPups: 99, silentMin: 'x', foo: 3, noNewAt: NaN })).toEqual({})
  expect(cleanLimits(null)).toEqual({})
  expect(cleanLimits([1])).toEqual({})
})

test('readKennel without file or with broken JSON returns defaults', async () => {
  expect(await readKennel(fake({}, { USERPROFILE: '/h' }).$)).toEqual({ limits: {}, maxHeavy: 2 })
  expect(await readKennel(fake({ '/h/.claude/bloodhound/kennel.json': '{kapot' }, { USERPROFILE: '/h' }).$)).toEqual({ limits: {}, maxHeavy: 2 })
})

test('readKennel strips a BOM', async () => {
  const files = { '/h/.claude/bloodhound/kennel.json': '\uFEFF{"limits":{"maxPack":5}}' }
  expect(await readKennel(fake(files, { USERPROFILE: '/h' }).$)).toEqual({ limits: { maxPack: 5 }, maxHeavy: 2 })
})

test('cleanLimits: counts must be whole, floors hold', () => {
  expect(cleanLimits({ maxPack: 2.5, aliveMs: 10_000, handoverAt: 10, noNewAt: 5 })).toEqual({})
  expect(cleanLimits({ aliveMs: 90_000, handoverAt: 20, noNewAt: 10 })).toEqual({ aliveMs: 90_000, handoverAt: 20, noNewAt: 10 })
})

test('limitsFor drops a bad run.json value instead of switching the guard off', () => {
  expect(limitsFor({ limits: { maxPups: null, silentMin: 5 } } as any)).toEqual({ ...LIMITS, silentMin: 5 })
})

test('readKennel reads limits and maxHeavy', async () => {
  const files = { '/h/.claude/bloodhound/kennel.json': '{"limits":{"maxPack":5},"maxHeavy":3}' }
  expect(await readKennel(fake(files, { USERPROFILE: '/h' }).$)).toEqual({ limits: { maxPack: 5 }, maxHeavy: 3 })
})

const D = '/h/.claude/bloodhound/runs/r1'
const L = `${D}/log.md`
const env = { USERPROFILE: '/h' }
test('appendLog adds a line to an existing log', async () => {
  const { $, files } = fake({ [L]: 'a\n' }, env)
  await appendLog($, 'r1', 'b')
  expect(files[L]).toBe('a\nb\n')
})
test('appendLog starts a missing log', async () => {
  const { $, files } = fake({}, env)
  await appendLog($, 'r1', 'b')
  expect(files[L]).toBe('b\n')
})
test('appendLog over 3 MiB moves the log to log-1.md and starts a fresh log.md', async () => {
  const { $, files } = fake({ [L]: 'old\n' }, env, {}, { [L]: LOG_MAX + 1 })
  await appendLog($, 'r1', 'new')
  expect(files[`${D}/log-1.md`]).toBe('old\n')
  expect(files[L]).toBe('new\n')
})
test('appendLog picks the first free log-<n>.md', async () => {
  const { $, files } = fake({ [L]: 'old\n', [`${D}/log-1.md`]: 'first\n' }, env, {}, { [L]: LOG_MAX + 1 })
  await appendLog($, 'r1', 'new')
  expect(files[`${D}/log-1.md`]).toBe('first\n')
  expect(files[`${D}/log-2.md`]).toBe('old\n')
  expect(files[L]).toBe('new\n')
})
test('appendLog at exactly 3 MiB does not split', async () => {
  const { $, files } = fake({ [L]: 'old\n' }, env, {}, { [L]: LOG_MAX })
  await appendLog($, 'r1', 'new')
  expect(`${D}/log-1.md` in files).toBe(false)
  expect(files[L]).toBe('old\nnew\n')
})
test('appendLog writes nothing when an existing log cannot be read', async () => {
  const { $, files, writes } = fake({ [L]: 'old\n' }, env, {}, { [L]: 10 }, [L])
  await appendLog($, 'r1', 'new')
  expect(files[L]).toBe('old\n')
  expect(writes).not.toContain(L)
})

test('appendLog over 3 MiB writes nothing when the log cannot be read', async () => {
  const { $, files, writes } = fake({ [L]: 'old\n' }, env, {}, { [L]: LOG_MAX + 1 }, [L])
  await appendLog($, 'r1', 'new')
  expect(files[L]).toBe('old\n')
  expect(writes).toEqual([])
})
test('appendLog writes nothing when stat and read fail but the file exists', async () => {
  const { $, files, writes } = fake({ [L]: 'old\n' }, env, {}, {}, [L])
  ;($.fs as any).stat = async () => { throw new Error('EIO') }
  ;($.fs as any).exists = async () => true
  await appendLog($, 'r1', 'new')
  expect(files[L]).toBe('old\n')
  expect(writes).toEqual([])
})

test('writeJson: a write that another writer cut short is written again', async () => {
  const { $, files, writes } = fake()
  const write = $.fs.write
  let cut = 2 // the first write of each file loses its closing brace (run 20261218-0605)
  $.fs.write = async (p: string, t: string) => { await write(p, cut-- > 0 ? t.slice(0, -1) : t) }
  await writeJson($, '/x.json', { a: 1 })
  expect(JSON.parse(files['/x.json'] as string)).toEqual({ a: 1 })
  expect(JSON.parse(files['/x.json.tmp'] as string)).toEqual({ a: 1 })
  expect(writes.length).toBe(4)
})

test('modifyJson: two changes at once both land', async () => {
  const { $, files } = fake({ '/p.json': '{"status":"working","n":0}' })
  // a slow reader (a tick on a busy machine) and a fast one (done) start together
  const read = $.fs.read
  $.fs.read = async (p: string) => { for (let i = 0; i < 5; i++) await Promise.resolve(); return read(p) }
  await Promise.all([
    modifyJson<any>($, '/p.json', (v) => ({ ...v, n: v.n + 1 })),
    modifyJson<any>($, '/p.json', (v) => ({ ...v, status: 'review' })),
  ])
  expect(JSON.parse(files['/p.json'] as string)).toEqual({ status: 'review', n: 1 })
})

test('writeJson: a valid read-back that differs (a newer write of another process) is left alone', async () => {
  const { $, files, writes } = fake()
  const write = $.fs.write
  $.fs.write = async (p: string, t: string) => { await write(p, t); if (p === '/x.json') files[p] = '{"a":2}' }
  await writeJson($, '/x.json', { a: 1 })
  expect(files['/x.json']).toBe('{"a":2}')
  expect(writes).toEqual(['/x.json.tmp', '/x.json'])
})

test('readKennel keeps valid model names only; modelsFor fills the aliases', async () => {
  const files = { '/h/.claude/bloodhound/kennel.json': JSON.stringify({ models: { build: 'claude-sonnet-5-6', review: 'x y', search: '--resume', plan: 'opus' } }) }
  const k = await readKennel(fake(files, { USERPROFILE: '/h' }).$)
  expect(k.models).toEqual({ build: 'claude-sonnet-5-6' })
  expect(modelsFor({ models: k.models } as any)).toEqual({ build: 'claude-sonnet-5-6', review: 'opus', search: 'haiku' })
  expect(modelsFor({} as any)).toEqual({ build: 'sonnet', review: 'opus', search: 'haiku' })
})
