import { test, expect } from 'claude-code/testing'
import { loosened } from '../hooks/lib/loosened'

const A = 'a1'.repeat(20), B = 'b2'.repeat(20)
// `status`: name-status fields; `diffs` per path; `show` per `<commit>:<path>`.
const make = (status: string[] | null, diffs: Record<string, string> = {}, show: Record<string, string> = {}) => ({
  process: { run: async (argv: string[]) => {
    const say = (s: string | null | undefined) => (s == null ? { exitCode: 128, stdout: '', stderr: 'fatal' } : { exitCode: 0, stdout: s, stderr: '' })
    if (argv.includes('--name-status')) return say(status && status.map((s) => `${s}\0`).join(''))
    if (argv[1] === 'show') return say(show[argv[2]!])
    return say(diffs[argv.at(-1)!])
  } },
})
const diff = (...lines: string[]) => ['diff --git a/x b/x', '--- a/x', '+++ b/x', '@@ -1,2 +1 @@', ...lines].join('\n')
const one = (path: string, ...lines: string[]) => loosened(make(['M', path], { [path]: diff(...lines) }), '/w', A, B)

test('loosened: a deleted test file, fewer assertions, new skip markers', async () => {
  expect(await loosened(make(['D', 'tests/a.test.ts', 'D', 'src/b.ts']), '/w', A, B)).toEqual(['tests/a.test.ts: deleted'])
  expect(await one('tests/a.test.ts', '-  expect(x).toBe(1)', '-  expect(y).toBe(2)', '+  run()')).toEqual(['tests/a.test.ts: 2 assertions fewer'])
  expect(await one('src/a.spec.ts', "-test('x', () => {", "+test.skip('x', () => {")).toEqual(['src/a.spec.ts: 1 skip or only marker more'])
  expect(await one('src/a.spec.ts', "+it.only('x', () => {")).toEqual(['src/a.spec.ts: 1 skip or only marker more'])
  expect(await one('test_a.py', '+@pytest.mark.xfail', '-    assert total == 3')).toEqual(['test_a.py: 1 assertion fewer, 1 skip or only marker more'])
  expect(await one('pkg/a_test.go', '+\tt.Skip("later")', '-\tt.Fatalf("no")')).toEqual(['pkg/a_test.go: 1 assertion fewer, 1 skip or only marker more'])
  expect(await one('tests/a.rs', '+#[ignore]')).toEqual(['tests/a.rs: 1 skip or only marker more'])
})

test('loosened: an assertion that is commented out is gone', async () => {
  expect(await one('tests/a.test.ts', '-  expect(x).toBe(1)', '+  // expect(x).toBe(1)')).toEqual(['tests/a.test.ts: 1 assertion fewer'])
})

test('loosened: the test script, the runner settings and the CI', async () => {
  const show = { [`${A}:package.json`]: '{"scripts":{"test":"vitest"}}', [`${B}:package.json`]: '{"scripts":{"test":"vitest || true"}}' }
  expect(await loosened(make(['M', 'package.json', 'M', '.github/workflows/ci.yml', 'M', 'vitest.config.ts', 'A', '.github/workflows/new.yml'], {}, show), '/w', A, B))
    .toEqual(['package.json: a test script or test setting changed', '.github/workflows/ci.yml: changed (CI)', 'vitest.config.ts: changed (test runner settings)'])
  const same = { [`${A}:package.json`]: '{"scripts":{"test":"x"},"version":"1"}', [`${B}:package.json`]: '{"scripts":{"test":"x"},"version":"2"}' }
  expect(await loosened(make(['M', 'package.json'], {}, same), '/w', A, B)).toEqual([])
})

test('loosened: a rename, more or changed assertions, a new file, plain code and fixtures say nothing', async () => {
  expect(await loosened(make(['R100', 'tests/a.test.ts', 'tests/b.test.ts'], { 'tests/b.test.ts': '' }), '/w', A, B)).toEqual([])
  expect(await one('tests/a.test.ts', '-  expect(x).toBe(1)', '+  expect(x).toBe(2)', '+  expect(y).toBe(2)')).toEqual([])
  expect(await loosened(make(['A', 'tests/n.test.ts', 'M', 'src/latest.ts', 'D', 'tests/data.json']), '/w', A, B)).toEqual([])
})

test('loosened: a test file renamed out of sight is named; git that cannot tell gives null', async () => {
  expect(await loosened(make(['R090', 'tests/a.test.ts', 'old/a.ts']), '/w', A, B)).toEqual(['tests/a.test.ts: renamed to old/a.ts, which no longer reads as a test'])
  expect(await loosened(make(null), '/w', A, B)).toBe(null)
  expect(await loosened(make(['M', 'tests/a.test.ts']), '/w', A, B)).toBe(null)
})

test('loosened: .gitattributes cannot hide a change', async () => {
  const seen: string[][] = [], $ = make(['M', 'tests/a.test.ts'], { 'tests/a.test.ts': '' }), run = $.process.run
  $.process.run = async (argv: string[]) => { seen.push(argv); return run(argv) }
  await loosened($, '/w', A, B)
  expect(seen[1]![1]).toBe('--literal-pathspecs')
  expect(seen[1]).toContain('--text')
  expect(seen[1]).toContain('--no-textconv')
})

test('loosened: a new runner config can leave tests out, so it is named', async () => {
  expect(await loosened(make(['A', 'vitest.config.ts', 'A', 'src/new.ts']), '/w', A, B)).toEqual(['vitest.config.ts: added (test runner settings)'])
})

test('loosened: a file renamed into a runner config is named too', async () => {
  expect(await loosened(make(['R090', 'src/foo.ts', 'vitest.config.ts']), '/w', A, B)).toEqual(['vitest.config.ts: added by renaming src/foo.ts (test runner settings)'])
})

const pkg = (a: any, b: any, command?: string) => loosened(make(['M', 'package.json'], {}, { [`${A}:package.json`]: JSON.stringify(a), [`${B}:package.json`]: JSON.stringify(b) }), '/w', A, B, command)
test('loosened: a script the test command reaches, and runner settings inside package.json', async () => {
  const hit = ['package.json: a test script or test setting changed']
  expect(await pkg({ scripts: { test: 'npm run unit', unit: 'jest' } }, { scripts: { test: 'npm run unit', unit: 'true' } })).toEqual(hit)
  expect(await pkg({ scripts: { check: 'node a.js' } }, { scripts: { check: 'true' } }, 'npm run check')).toEqual(hit)
  expect(await pkg({ jest: {} }, { jest: { testPathIgnorePatterns: ['.'] } })).toEqual(hit)
  expect(await pkg({ scripts: { test: 'jest', build: 'a' } }, { scripts: { test: 'jest', build: 'b' } })).toEqual([])
})

test('loosened: of a shared settings file only the part about tests counts', async () => {
  const py = (a: string, b: string) => loosened(make(['M', 'pyproject.toml'], {}, { [`${A}:pyproject.toml`]: a, [`${B}:pyproject.toml`]: b }), '/w', A, B)
  expect(await py('[project]\nname="a"\n[tool.pytest.ini_options]\naddopts=""\n', '[project]\nname="b"\n[tool.pytest.ini_options]\naddopts=""\n')).toEqual([])
  expect(await py('[project]\n', '[project]\n[tool.pytest.ini_options]\naddopts="--ignore=tests"\n')).toEqual(['pyproject.toml: its test settings changed'])
  expect(await loosened(make(['A', 'vite.config.ts'], {}, { [`${B}:vite.config.ts`]: 'export default { test: { exclude: ["**"] } }' }), '/w', A, B)).toEqual(['vite.config.ts: its test settings changed'])
  expect(await loosened(make(['A', 'conftest.py']), '/w', A, B)).toEqual(['conftest.py: added (test runner settings)'])
})

test('loosened: a changed test file without a readable change is not called fine', async () => {
  expect(await loosened(make(['M', 'tests/a.test.ts'], { 'tests/a.test.ts': '' }), '/w', A, B)).toBe(null)
})
