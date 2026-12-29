import { test, expect } from 'claude-code/testing'
import { absIn, changedFiles, dirty, runVerify, shell } from '../hooks/lib/verify'

const GIT = 'C:/Program Files/Git'
const make = (o: { win?: boolean; execPath?: string; bash?: boolean; run?: () => any; git?: any } = {}) => {
  const runs: { argv: string[]; init: any }[] = []
  let t = 0
  const $ = {
    env: { get: async (n: string) => (o.win && n === 'OS' ? 'Windows_NT' : undefined) },
    clock: { now: async () => (t += 1000) },
    fs: { stat: async (p: string) => { if (o.bash === false || p !== `${GIT}/bin/bash.exe`) throw new Error('ENOENT'); return { kind: 'file' } } },
    process: { run: async (argv: string[], init: any) => {
      runs.push({ argv, init })
      if (argv[1] === '--exec-path') return { exitCode: 0, stdout: `${o.execPath ?? `${GIT}/mingw64/libexec/git-core`}\n`, stderr: '' }
      if (argv[0] === 'git') return o.git ?? { exitCode: 128, stdout: '', stderr: 'fatal' }
      return o.run ? o.run() : { exitCode: 0, stdout: 'ok\n', stderr: '' }
    } },
  }
  return { $, runs }
}

test('shell: bash with pipefail, else sh; on Windows only the bash that Git brings', async () => {
  expect(await shell(make().$, '/w')).toEqual(['sh', '-c'])
  expect(await shell(make({ win: true }).$, 'C:/w')).toEqual([`${GIT}/bin/bash.exe`, '-o', 'pipefail', '-c'])
  const nix = make()
  nix.$.fs.stat = async (p: string) => { if (p !== '/usr/bin/bash') throw new Error('ENOENT'); return { kind: 'file' } }
  expect(await shell(nix.$, '/w')).toEqual(['/usr/bin/bash', '-o', 'pipefail', '-c'])
  expect(await shell(make({ win: true, bash: false }).$, 'C:/w')).toBe(null)
  expect(await shell(make({ win: true, execPath: 'C:/odd/place' }).$, 'C:/w')).toBe(null)
  expect(await runVerify(make({ win: true, bash: false }).$, 'C:/w', 'x')).toMatchObject({ error: expect.stringContaining('Git Bash') })
})

test('runVerify: the command is one untouched argument; the exit code decides; the last 40 lines stay', async () => {
  const cmd = 'cd "a b" && npm test -- --grep \'x $y\''
  const s = make()
  expect(await runVerify(s.$, '/w x', cmd)).toMatchObject({ ok: true, exitCode: 0, tail: 'ok' })
  expect(s.runs).toEqual([{ argv: ['sh', '-c', cmd], init: { cwd: '/w x', timeoutMs: 600_000 } }])
  const long = Array.from({ length: 60 }, (_, i) => `l${i}`).join('\n')
  const r: any = await runVerify(make({ run: () => ({ exitCode: 2, stdout: long, stderr: 'boom' }) }).$, '/w', 'x')
  expect(r).toMatchObject({ ok: false, exitCode: 2 })
  expect(r.tail.split('\n').length).toBe(40)
  expect(r.tail.endsWith('l59\nboom')).toBe(true)
  expect(await runVerify(make({ run: () => { throw new Error('ENOENT sh') } }).$, '/w', 'x')).toEqual({ error: 'it could not run: ENOENT sh' })
})

test('dirty: git status lines, without loose screenshots and the settings copy; null when git fails', async () => {
  const out = '?? .claude/settings.local.json\n?? "shots/a b.png"\n M logo.png\n?? notes.txt\n'
  expect(await dirty(make({ git: { exitCode: 0, stdout: out, stderr: '' } }).$, '/w')).toEqual([' M logo.png', '?? notes.txt'])
  expect(await dirty(make({ git: { exitCode: 0, stdout: '', stderr: '' } }).$, '/w')).toEqual([])
  expect(await dirty(make().$, '/w')).toBe(null)
})

test('changedFiles splits on NUL; absIn keeps full paths', async () => {
  expect(await changedFiles(make({ git: { exitCode: 0, stdout: 'a b\0ü.ts\0', stderr: '' } }).$, '/w', 'x', 'y')).toEqual(['a b', 'ü.ts'])
  expect(await changedFiles(make().$, '/w', 'x', 'y')).toBe(null)
  expect([absIn('/w/', 'a\\b.png'), absIn('/w', 'C:\\x.png'), absIn('/w', '/x.png')]).toEqual(['/w/a/b.png', 'C:/x.png', '/x.png'])
})
