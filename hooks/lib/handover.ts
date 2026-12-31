// handover_alpha: writes handover.md and opens a fresh terminal that resumes the run, in one step.
import { appendLog, runDir } from './runs'
import { projectOf } from './start'

type Dollar = any
type Res = Promise<{ result: string; deny?: undefined } | { deny: string; result?: undefined }>

const AGAIN_MS = 120_000
const LATE_MS = 180_000
// run id -> the terminal this session opened for it
const opened = new Map<string, { at: number; name: string; paste: string; told?: boolean }>()

// For tick, when a newer alpha has the run: null unless this session opened the terminal; only once.
export function takeoverNotice(run: string): string | null {
  const o = opened.get(run)
  opened.delete(run)
  return o ? `[bloodhound] the new alpha took over. Tell the user in one line that the hunt goes on in ${o.name} and that this window can be closed, then do nothing more.` : null
}
// For tick, while this session is still the alpha: once per opened terminal. `wt` exits 0 even when claude never starts.
export function lateNotice(run: string, now: number): string | null {
  const o = opened.get(run)
  if (!o || o.told || now - o.at <= LATE_MS) return null
  o.told = true
  return `[bloodhound] the new alpha did not take over. Ask the user to check the window ${o.name}, call handover_alpha again with force: true, or ask the user to paste this in a new terminal:\n${o.paste}`
}

// The project root, also from deep inside a worktree the old alpha got stuck in. Only the plugin's own worktrees are
// stripped: a project root can itself be a worktree.
export function rootOf(cwd: string): string {
  const dir = cwd.split('\\').join('/').replace(/\/+$/, '')
  const worktree = /^.*\/\.claude\/worktrees\/(bh|reports)-[^/]+(?=\/|$)/.exec(dir)?.[0]
  return (worktree && projectOf(worktree)) || dir
}

const psq = (s: string) => `'${s.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'` // PowerShell also closes a string on curly quotes
const shq = (s: string) => `'${s.split("'").join(`'\\''`)}'`

async function ran($: Dollar, argv: string[]): Promise<boolean> {
  return Promise.resolve().then(() => $.process.run(argv, { timeoutMs: 30_000 })).then((r: any) => r.exitCode === 0, () => false)
}

// An open Terminal can hold the variables of the Claude session that started it; they would make the new alpha a child
// session without a transcript. Through sh, because the user's own shell may be fish.
const CLEAN = `sh -c 'for v in $(env | sed -nE "s/^(CLAUDE[A-Z0-9_]*|NO_COLOR)=.*/\\1/p"); do unset "$v"; done; exec "$0" "$@"'`

// Never through Git Bash or cmd: they change the leading `/bloodhound:...` or break the quotes.
async function openTerminal($: Dollar, root: string, name: string, run: string): Promise<{ ok: boolean; paste: string }> {
  const claude = `claude --remote-control ${name} -n ${name} '/bloodhound:alpha resume ${run}'`
  if ((await $.env.get('OS')) !== 'Windows_NT') {
    const cd = `cd ${shq(root)} && `
    // env -i: a Terminal that starts now keeps the environment of its starter, for every later window too.
    const ok = await ran($, ['env', '-i', 'osascript', '-e', 'on run argv', '-e', 'tell application "Terminal" to do script (item 1 of argv)', '-e', 'end run', `${cd}${CLEAN} ${claude}`])
    return { ok, paste: `${cd}${claude}` }
  }
  // A new tab inherits these and then has no colours and no transcript; `env` of process.run can only add.
  const command = `Get-ChildItem Env:CLAUDE*, Env:NO_COLOR -ErrorAction SilentlyContinue | Remove-Item; ${claude}`
  const shell = (await ran($, ['pwsh', '-NoProfile', '-Command', 'exit 0'])) ? 'pwsh' : 'powershell'
  // The window closes with the session, but stays when claude could not start or stopped with an error.
  const shown = `${command}; if (-not $?) { Read-Host 'claude stopped with an error, press Enter' }`
  const wt = (s: string) => s.split(';').join('\\;') // wt splits its command line on `;`
  const ok = (await ran($, ['wt', 'new-tab', '-d', wt(root), shell, '-Command', wt(shown)]))
    // process.run gives no window of its own, so Start-Process opens one.
    || (await ran($, [shell, '-NoProfile', '-Command', `Start-Process ${shell} -WorkingDirectory ${psq(root)} -ArgumentList ${psq(`-Command "${shown}"`)}`]))
  return { ok, paste: `Set-Location -LiteralPath ${psq(root)}; ${command}` }
}

// The caller checked that this session is the alpha of `run`.
export async function onHandoverAlpha($: Dollar, run: string, e: any): Res {
  const text = String(e.text ?? '').trim()
  if (!text) return { deny: 'bloodhound: give the handover text: state, open questions, status per pack, next steps, and every correction or preference the user gave.' }
  const dir = await runDir($, run)
  await $.fs.write(`${dir}/handover.md`, `${text}\n`)
  const now: number = await $.clock.now()
  const before = opened.get(run)
  if (!e.force && before && now - before.at < AGAIN_MS)
    return { deny: `bloodhound: a terminal for the new alpha was opened ${Math.round((now - before.at) / 1000)} s ago; handover.md is updated. If it failed to start, call handover_alpha again with force: true.` }
  const name = `bh-alpha-${run}`
  const entry = { at: now, name, paste: '' }
  opened.set(run, entry) // before the first await below: two calls at once open one window
  const { ok, paste } = await openTerminal($, rootOf(String(await $.session.cwd())), name, run)
  if (!ok) {
    opened.delete(run)
    return { deny: `bloodhound: could not open a terminal. handover.md is written. Ask the user to paste this in a new terminal:\n${paste}` }
  }
  entry.paste = paste
  await appendLog($, run, `${new Date(now).toISOString()} alpha handover: opened a terminal (${name})`).catch(() => {})
  return { result: `Opened a new terminal (${name}); handover.md is written. End your turn now and call no run tool: the mod tells you when the new alpha took over, or that it did not.` }
}
