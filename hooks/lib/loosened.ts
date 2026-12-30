// What a pack did to the tests that judge it. A green run says nothing about a test that was loosened to get green.
import { gitRaw } from './verify'

type Dollar = any

const CODE = /\.(?:[cm]?[jt]sx?|py|go|rs|rb|java|kt|cs|php|swift|vue|svelte|dart|exs?|scala|sh|bats)$/i
const TEST = /(?:^|\/)(?:tests?|__tests__|specs?|e2e|cypress)\/|[._-](?:test|spec|cy)\.\w+$|(?:^|\/)test_[^/]+$|[a-z0-9](?:Tests?|Spec)\.\w+$/
const CI = /(?:^|\/)(?:\.github\/workflows\/[^/]+|\.gitlab-ci\.ya?ml|azure-pipelines\.ya?ml|Jenkinsfile|\.circleci\/config\.ya?ml)$/
const RUNNER = /(?:^|\/)(?:(?:vitest|jest|playwright|cypress|karma)\.(?:config|workspace)\.\w+|\.mocharc\.\w+|pytest\.ini|tox\.ini|conftest\.py|phpunit\.xml(?:\.dist)?)$/
const ASSERT = /\bexpect\w*\s*\(|\bassert\w*\s*[.!(]|\bassert\s|\.should\b|\bt\.(?:Error|Fatal)f?\(/g
const SKIP = /\b(?:describe|it|test|suite|context)(?:\.\w+)*\.(?:skip|skipIf|only|todo|fixme)\b|\b(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(|\b(?:pytest\.mark|unittest)\.(?:skip|xfail)|\bpytest\.(?:skip|xfail)\s*\(|#\[ignore|\bt\.Skip\w*\(|@(?:Ignore|Disabled)\b|\{\s*(?:skip|only|todo)\s*:\s*(?!false)/g
// A test that is commented out counts as gone. `#[` is a Rust attribute, no comment.
const COMMENT = /^\s*(?:\/\/|\/?\*|#(?!\[)|<!--)/

const count = (lines: string[], re: RegExp) => lines.reduce((n, l) => n + (COMMENT.test(l) ? 0 : l.match(re)?.length ?? 0), 0)
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

// What package.json says about the tests: the scripts with "test" in their name, those the test command names and every
// script these call, and the settings of a runner kept in the same file. null when it cannot be read.
const RUNNER_KEYS = ['jest', 'vitest', 'mocha', 'ava', 'c8', 'nyc']
const calls = (text: string) => [...text.matchAll(/\b(?:npm|pnpm|yarn|bun)\s+(?:run(?:-script)?\s+)?(?:-\S+\s+)*([\w:.-]+)/g)].map((m) => m[1]!)
function testScripts(raw: string, command: string): string | null {
  let doc: any
  try { doc = JSON.parse(raw) } catch { return null }
  const scripts: Record<string, unknown> = doc?.scripts ?? {}, seen = new Set<string>()
  const todo = [...Object.keys(scripts).filter((k) => /test/i.test(k)), ...calls(command)]
  while (todo.length) {
    const k = todo.pop()!
    if (seen.has(k) || !(k in scripts)) continue
    seen.add(k)
    todo.push(`pre${k}`, `post${k}`, ...calls(String(scripts[k])))
  }
  return JSON.stringify([[...seen].sort().map((k) => [k, scripts[k]]), RUNNER_KEYS.map((k) => doc?.[k] ?? null)])
}

// Files that hold more than test settings: only the part about tests counts.
const SHARED = /(?:^|\/)(?:vite\.config\.\w+|pyproject\.toml|setup\.cfg)$/
const testPart = (path: string, raw: string): string => /vite\.config/.test(path) ? (/\btest\s*:/.test(raw) ? raw : '')
  : raw.split(/^(?=\[)/m).filter((part) => /^\[tool[.:](?:pytest|coverage)/.test(part)).join('').trim()

// One line per loosened thing, [] when there is none, null when git could not tell.
// shortcut: known markers by pattern, so a test that is always true, a Makefile and tests inside a source file (Rust) go unseen; a parser per language when that bites.
export async function loosened($: Dollar, cwd: string, from: string, to: string, command = ''): Promise<string[] | null> {
  const git = async (args: string[]) => { const r = await gitRaw($, cwd, args); return r?.exitCode === 0 ? r.stdout : null }
  const raw = await git(['diff', '--name-status', '-M', '-z', from, to])
  if (raw === null) return null
  const f = raw.split('\0'), changed: { how: string; old: string; path: string }[] = []
  for (let i = 0; f[i];) {
    const how = f[i]![0]!, two = how === 'R' || how === 'C'
    changed.push({ how, old: f[i + 1] ?? '', path: f[i + (two ? 2 : 1)] ?? '' })
    i += two ? 3 : 2
  }
  const out: string[] = []
  for (const { how, old, path } of changed) {
    const shared = [old, path].find((x) => SHARED.test(x))
    if (shared) {
      const a = how === 'A' ? '' : await git(['show', `${from}:${old}`]), b = how === 'D' ? '' : await git(['show', `${to}:${path}`])
      if (a === null || b === null) return null
      if (testPart(shared, a) !== testPart(shared, b)) out.push(`${shared}: its test settings changed`)
      continue
    }
    // New files loosen nothing, except settings that tell the runner what to leave out.
    if (how === 'A' || how === 'C') { if (RUNNER.test(path)) out.push(`${path}: added (test runner settings)`); continue }
    if (how === 'R' && RUNNER.test(path) && !RUNNER.test(old)) { out.push(`${path}: added by renaming ${old} (test runner settings)`); continue }
    if (CI.test(old) || RUNNER.test(old)) { out.push(`${old}: ${how === 'D' ? 'deleted' : 'changed'} (${CI.test(old) ? 'CI' : 'test runner settings'})`); continue }
    if (/(?:^|\/)package\.json$/.test(old)) {
      const a = await git(['show', `${from}:${old}`]), b = how === 'D' ? '{}' : await git(['show', `${to}:${path}`])
      if (a === null || b === null) return null
      if (testScripts(a, command) !== testScripts(b, command)) out.push(`${old}: a test script or test setting changed`)
      continue
    }
    if (!TEST.test(old) || !CODE.test(old)) continue
    if (how === 'D') { out.push(`${old}: deleted`); continue }
    if (how === 'R' && (!TEST.test(path) || !CODE.test(path))) { out.push(`${old}: renamed to ${path}, which no longer reads as a test`); continue }
    // --text: a line in .gitattributes (`*.test.ts -diff`) must not hide what changed.
    // Literal: a file name such as `:(exclude)x.test.ts` must not steer git.
    const diff = await git(['--literal-pathspecs', 'diff', '-U0', '-M', '--text', '--no-textconv', '--no-color', '--no-ext-diff', from, to, '--', ...new Set([old, path])])
    if (diff === null || (how === 'M' && !diff.trim())) return null
    // From the first hunk on: the header lines start with --- and +++ too.
    const lines = diff.split(/\r?\n/), body = lines.slice(Math.max(0, lines.findIndex((l) => l.startsWith('@@'))))
    const gone = body.filter((l) => l[0] === '-').map((l) => l.slice(1)), added = body.filter((l) => l[0] === '+').map((l) => l.slice(1))
    const fewer = count(gone, ASSERT) - count(added, ASSERT), skips = count(added, SKIP) - count(gone, SKIP)
    const what = [...(fewer > 0 ? [`${some(fewer, 'assertion')} fewer`] : []), ...(skips > 0 ? [`${some(skips, 'skip or only marker')} more`] : [])]
    if (what.length) out.push(`${path}: ${what.join(', ')}`)
  }
  return out
}
