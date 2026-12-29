import { test, expect } from 'claude-code/testing'
import { cdReason, onGuard } from '../hooks/lib/guard'
import { register } from '../hooks/register'

const WT = '.claude/worktrees/reports-x'

test('guard: Bash refuses a cd that moves the session into a worktree', () => {
  for (const c of [
    `cd ${WT}/docs && cat report.md`, // the real case
    `cd ${WT}`,
    `cd "/w x/${WT}/docs"`,
    `cd '.claude\\worktrees\\reports-x'; ls`,
    `cd .claude\\worktrees\\reports-x`,
    `pushd ${WT} && ls`,
    `chdir ${WT}`,
    `ls && cd -P ${WT}`,
    `false || cd -- ${WT}`,
    `echo a | cd ${WT}`,
    `echo a\ncd ${WT}\nls`,
    `{ cd ${WT}; ls; }`,
    `if true; then cd ${WT}; fi`,
    `D=/w/${WT}; cd "$D" && ls`,
    `export D="${WT}"\ncd \${D}/docs`,
    `(ls) && cd ${WT}`,
    `cat <<EOF > f\ntext\nEOF\ncd ${WT}`,
  ]) expect([c, !!cdReason('Bash', c)]).toEqual([c, true])
})

test('guard: PowerShell refuses every spelling of a folder change', () => {
  for (const c of [
    `cd ${WT}/docs; Get-Content report.md`,
    `Set-Location "C:\\w x\\.claude\\worktrees\\reports-x"`,
    `set-location -LiteralPath '${WT}'`,
    `Set-Location -Path:${WT}`,
    `sl ${WT} && ls`,
    `Push-Location ${WT}; ls; Pop-Location`,
    `chdir ${WT}`,
    `pushd ${WT}`,
    `(cd ${WT}; ls)`, // parentheses do not isolate in PowerShell
    `$d = "${WT}"; Set-Location $d`,
    `$d="C:/w/${WT}"\ncd "$d/docs"`,
    `try { cd ${WT} } finally { Write-Output done }`,
  ]) expect([c, !!cdReason('PowerShell', c)]).toEqual([c, true])
})

test('guard: the documented forms and mere mentions pass', () => {
  for (const c of [
    `(cd "${WT}" && claude --bg --name bh-a "$(cat "/h/b.md")")`,
    `(cd ${WT}/docs && cat report.md) && ls`,
    `x=$(cd ${WT} && git rev-parse HEAD)`,
    `git -C ${WT} status`,
    `cat /w/${WT}/docs/report.md`,
    `ls && cat ${WT}/a`,
    `echo "cd ${WT} && ls"`,
    `echo 'do not; cd ${WT}'`,
    `# cd ${WT}`,
    `cat <<'EOF' > brief.md\ncd ${WT}\nEOF\nls`,
    `cat <<-EOF\n\tcd ${WT}\n\tEOF`,
    `bash -c "cd ${WT} && ls"`,
    `cd /w && ls`,
    `cd .claude/worktrees && ls`,
    `grep cd ${WT}/a`,
  ]) expect([c, cdReason('Bash', c)]).toEqual([c, null])
  for (const c of [
    `Push-Location "${WT}"; try { claude --bg (Get-Content -Raw "b.md") } finally { Pop-Location }`,
    `Push-Location ${WT}\ntry {\n  npm test\n} finally {\n  Pop-Location\n}`,
    `git -C ${WT} log`,
    `Write-Output "cd ${WT}"`,
    `$t = @'\ncd ${WT}\n'@\nSet-Content f $t`,
    `<# cd ${WT} #> Get-ChildItem`,
  ]) expect([c, cdReason('PowerShell', c)]).toEqual([c, null])
})

test('guard: the refusal fills in the form for the shell; other tools and bad input pass', () => {
  expect(cdReason('Bash', `cd ${WT}/docs && ls`)).toContain(`(cd "${WT}/docs" && <command>)`)
  expect(cdReason('PowerShell', `cd ${WT}`)).toContain(`Push-Location "${WT}"; try { <command> } finally { Pop-Location }`)
  expect(cdReason('Monitor', `cd ${WT}`)).toBe(null)
  expect(cdReason('Bash', undefined)).toBe(null)
  expect(cdReason('Bash', { toString() { throw new Error('broken') } })).toBe(null)
})

test('guard: only the alpha of a run is guarded', async () => {
  const run = async (role: string) => {
    let ran = 0
    const $ = { state: { get: async () => ({ value: { role, run: 'r1', name: null } }) }, env: { get: async () => undefined } }
    const r: any = await onGuard($, { tool: 'Bash', command: `cd ${WT}` }, async () => { ran++; return {} })
    return [!!r.deny, ran]
  }
  expect(await run('alpha')).toEqual([true, 0])
  for (const role of ['pack', 'retired', 'none']) expect(await run(role)).toEqual([false, 1])
})

test('guard: hooked on Bash and PowerShell, next to the pack hook', () => {
  const hooks: any[] = []
  register(((...a: any[]) => { hooks.push(a); return { catch: () => {} } }) as any, undefined as any)
  const calls = hooks.filter((h) => h[0] === 'tool.call')
  for (const tool of ['Bash', 'PowerShell']) expect(calls.some((h) => h[1].tool === tool)).toBe(true)
  expect(calls.filter((h) => typeof h[1] === 'function').length).toBe(1)
})

test('guard: a folder built from parts, chained or looped is still refused', () => {
  for (const c of [
    `WT=$(pwd)/${WT}; cd "$WT"`,
    `cd $(git rev-parse --show-toplevel)/${WT}`,
    `cd .claude/worktrees && cd bh-a`,
    `for d in .claude/worktrees/*; do cd $d; ls; done`,
    `echo it\\'s; cd ${WT}`,
  ]) expect([c, !!cdReason('Bash', c)]).toEqual([c, true])
  for (const c of [
    `$wt = Join-Path $PWD "${WT}"; Set-Location $wt`,
    `Set-Location (Join-Path $PWD "${WT}")`,
    `cd -ErrorAction Stop ${WT}`,
  ]) expect([c, !!cdReason('PowerShell', c)]).toEqual([c, true])
})

test('guard: a background cd, a way back out and a heredoc text pass', () => {
  for (const c of [
    `cd ${WT} && npm run dev &`,
    `cd ${WT}/../../..`,
    `git commit -m "$(cat <<'EOF'\nfix the "guard\ncd ${WT}\nEOF\n)"`,
    `git commit -m "$(cat <<EOF\nit's done\ncd ${WT}\nEOF\n)"`,
  ]) expect([c, cdReason('Bash', c)]).toEqual([c, null])
  for (const c of [`cd ${WT} && npm test 2>&1`, `cd ${WT} |& cat`]) expect([c, !!cdReason('Bash', c)]).toEqual([c, true])
})

test('guard: a root that is itself a worktree may cd inside itself, not into a pack worktree', async () => {
  const deny = async (cwd: string, command: string) => {
    const $ = { state: { get: async () => ({ value: { role: 'alpha', run: 'r1', name: null } }) }, env: { get: async () => undefined }, session: { cwd: async () => cwd } }
    return !!((await onGuard($, { tool: 'Bash', command }, async () => ({}))) as any).deny
  }
  const own = 'C:\\w\\.claude\\worktrees\\feat'
  expect(await deny(own, `cd /c/w/.claude/worktrees/feat/src && ls`)).toBe(false)
  expect(await deny(`${own}\\src`, `cd "C:/w/.claude/worktrees/feat"`)).toBe(false)
  expect(await deny(own, `cd C:/w/.claude/worktrees/feat/.claude/worktrees/bh-a`)).toBe(true)
  expect(await deny(own, `cd C:/w/.claude/worktrees/other`)).toBe(true)
  // Stuck in a pack worktree: that is not the session's own root.
  expect(await deny('/w/.claude/worktrees/bh-x', `cd /w/.claude/worktrees/bh-x/docs`)).toBe(true)
})
