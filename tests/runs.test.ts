import { test, expect } from 'claude-code/testing'
import { readJson, writeJson, listPacks, newPack, readPack, writePack, runDir } from '../hooks/lib/runs'
import { getRole, setRole } from '../hooks/lib/role'

// The test `$` has no fs, env or state noun (only the hooks' environment does), and `on('fs.read')`
// answers nothing, so these tests hand the functions a small in-memory `$`. The lib types are loose for this.
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const fake = (files: Record<string, string> = {}, env: Record<string, string> = {}, state: { v?: unknown } = {}) => {
  const writes: string[] = []
  const $ = {
    fs: {
      read: async (p: string) => { if (!(p in files)) throw new Error('ENOENT'); return files[p] as string },
      write: async (p: string, t: string) => { writes.push(p); files[p] = t },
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

test('writeJson writes the tmp file first', async () => {
  const { $, files, writes } = fake()
  await writeJson($, '/x.json', { a: 1 })
  expect(writes[0]).toBe('/x.json.tmp')
  expect(JSON.parse(files['/x.json'] as string)).toEqual({ a: 1 })
})

test('listPacks skips a broken file', async () => {
  const dir = '/home/.claude/watchdog/runs/r1/pack'
  const { $ } = fake({ [`${dir}/a.json`]: JSON.stringify(newPack('a')), [`${dir}/b.json`]: '{kapot' }, { USERPROFILE: '/home' })
  expect((await listPacks($, 'r1')).map((p) => p.name)).toEqual(['a'])
})

test('getRole: none, env, and state wins over env', async () => {
  expect(await getRole(fake().$)).toEqual({ role: 'none', run: null, name: null })
  const env = { WATCHDOG_ROLE: 'pack' }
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
