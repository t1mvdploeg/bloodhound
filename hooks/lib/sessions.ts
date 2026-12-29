// Background sessions through the claude CLI: `$.process.run` runs it without a shell.
type Dollar = any

async function claude($: Dollar, args: string[]): Promise<{ exitCode: number; stdout: string; stderr: string } | null> {
  // On Windows `claude` is a .cmd shim, which only cmd starts. One try: a timeout is not run a second time.
  const argv = (await $.env.get('OS')) === 'Windows_NT' ? ['cmd', '/c', 'claude', ...args] : ['claude', ...args]
  return Promise.resolve().then(() => $.process.run(argv, { timeoutMs: 30_000 })).catch(() => null)
}

// The session ids `claude agents` lists (running background and interactive sessions), or null when it cannot tell.
export async function liveSessions($: Dollar): Promise<Set<string> | null> {
  const r = await claude($, ['agents', '--json'])
  if (!r || r.exitCode !== 0) return null
  try {
    const list = JSON.parse(r.stdout)
    return Array.isArray(list) ? new Set(list.map((a: any) => String(a?.sessionId ?? '')).filter(Boolean)) : null
  } catch { return null }
}

// The sessions that stand still at a dialog only the user can answer, with what it is (`permission prompt`). The row's
// `state: blocked` is no use here: an idle session that waits for a message has it too.
export async function dialogs($: Dollar): Promise<Map<string, string>> {
  const r = await claude($, ['agents', '--json'])
  try {
    const list = JSON.parse(r?.exitCode === 0 ? r.stdout : '[]')
    return new Map((Array.isArray(list) ? list : []).filter((a: any) => a?.status === 'waiting' && a.sessionId)
      .map((a: any) => [String(a.sessionId), String(a.waitingFor ?? 'question').replace(/[^A-Za-z ]/g, '').slice(0, 40)]))
  } catch { return new Map() }
}

// `claude stop` takes the short id (the first 8 characters of the session id). It also ends the session's own
// background commands, such as a dev server; the conversation stays (`claude attach <id>`).
export async function stopSession($: Dollar, sessionId: string): Promise<boolean> {
  const short = /^[0-9a-f]{8}/i.exec(sessionId)?.[0]
  if (!short) return false
  return (await claude($, ['stop', short]))?.exitCode === 0
}

// This session is finished and signed off: close it, or every hunt leaves its terminals open. `claude stop` ends a
// background session (/exit does nothing there); one in a terminal is still here after it and gets /exit, which waits
// until the session is idle. The conversation stays (`claude --resume`). False when neither worked.
// Only from a timer: a command run from a hook the turn waits on is refused.
export async function leave($: Dollar): Promise<boolean> {
  await stopSession($, String(await $.session.id())).catch(() => false)
  return Promise.resolve().then(() => $.command.run({ command: 'exit' })).then(() => true, () => false)
}

// A dev server a pack started outlives `claude stop`: its shell is orphaned (live test 20261218-2202).
// Only a dev-server runtime (node, python and the like) that listens on one of the pack's own ports and started after
// the pack was registered is stopped: a server of another project that was there before, or a system listener such as
// Docker's or WSL's, is never touched. Returns a line per port. Windows through Get-NetTCPConnection, macOS and Linux through lsof and ps.
export async function stopPorts($: Dollar, ports: number[], since: string): Promise<string[]> {
  if (!ports.length) return []
  const t = Date.parse(since)
  if (Number.isNaN(t)) return ports.map((n) => `port ${n}: stop its dev server yourself`)
  const good = ports.filter((x) => Number.isInteger(x) && x >= 1024 && x <= 65535)
  if ((await $.env.get('OS')) !== 'Windows_NT') {
    const now: number = await $.clock.now()
    const out: string[] = []
    for (const n of good) out.push(`port ${n}: ${await stopPortUnix($, n, t, now)}`)
    return out
  }
  const out: string[] = []
  for (const n of good) {
    // The port and the time are numbers: nothing from a file reaches the command as text.
    const ps = `$c = Get-NetTCPConnection -LocalPort ${n} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if (-not $c) { 'free' }; foreach ($id in $c) { $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if (-not $p) { "gone $id" } elseif (-not $p.StartTime) { "kept $id (start time unreadable)" } elseif ($p.ProcessName -notmatch '^(node|python[0-9.]*|py|bun|deno|ruby|php|dotnet|java)$') { "kept $id $($p.ProcessName) (not a dev server)" } elseif ($p.StartTime.ToUniversalTime() -ge [DateTimeOffset]::FromUnixTimeMilliseconds(${t}).UtcDateTime) { Stop-Process -Id $id -Force; "stopped $id $($p.ProcessName)" } else { "kept $id $($p.ProcessName) (older than the pack)" } }`
    const r = await Promise.resolve().then(() => $.process.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', ps], { timeoutMs: 30_000 })).catch(() => null)
    const said = r?.exitCode === 0 ? String(r.stdout).trim().split(/\r?\n/).filter(Boolean).join(', ') : ''
    out.push(said ? `port ${n}: ${said}` : `port ${n}: could not check; stop its dev server yourself`)
  }
  return out
}

// `ps -o etime=`: elapsed time as [[dd-]hh:]mm:ss, in seconds (macOS ps has no etimes).
export function etimeSeconds(s: string): number | null {
  const m = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(s)
  return m ? ((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3])) * 60 + Number(m[4]) : null
}

// The same rule as on Windows: a dev-server runtime on this port that started at or after `since` (ms) gets a TERM.
const DEV = /^(node|python[0-9.]*|py|bun|deno|ruby|php|dotnet|java)$/i // macOS framework Python is `Python`; -notmatch on Windows ignores case too
async function stopPortUnix($: Dollar, n: number, since: number, now: number): Promise<string> {
  const run = (argv: string[]) => Promise.resolve().then(() => $.process.run(argv, { timeoutMs: 30_000 })).catch(() => null)
  // -w: Linux lsof warns on stderr about mounts it cannot stat, also when the port is free.
  const l = await run(['lsof', '-w', '-nP', `-iTCP:${n}`, '-sTCP:LISTEN', '-Fpc'])
  const text = String(l?.stdout ?? '').trim()
  // lsof exits 1 with no output when nothing listens; any other answer (a timeout, a kill) is no answer.
  if (l?.exitCode === 1 && !text) return 'free'
  if (l?.exitCode !== 0 || !text) return 'could not check; stop its dev server yourself'
  const procs: { pid: string; cmd: string }[] = []
  for (const line of text.split(/\r?\n/)) {
    if (/^p\d+$/.test(line)) procs.push({ pid: line.slice(1), cmd: '' })
    else if (line.startsWith('c') && procs.length) procs[procs.length - 1]!.cmd = line.slice(1)
  }
  if (!procs.length) return 'could not check; stop its dev server yourself'
  const said: string[] = []
  for (const { pid, cmd } of procs) {
    if (!DEV.test(cmd)) { said.push(`kept ${pid} ${cmd} (not a dev server)`); continue }
    const e = await run(['ps', '-o', 'etime=', '-p', pid])
    const sec = e?.exitCode === 0 ? etimeSeconds(String(e.stdout)) : null
    if (sec === null) { said.push(e?.exitCode === 1 ? `gone ${pid}` : `kept ${pid} (start time unreadable)`); continue }
    if (now - sec * 1000 < since) { said.push(`kept ${pid} ${cmd} (older than the pack)`); continue }
    said.push((await run(['kill', '-TERM', pid]))?.exitCode === 0 ? `stopped ${pid} ${cmd}` : `kept ${pid} ${cmd} (kill failed)`)
  }
  return said.join(', ')
}
