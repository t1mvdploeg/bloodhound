// The cd guard: a `cd` into a worktree moves the alpha's session there for good, and then it can start no more packs.
import { rootOf } from './handover'
import { getRole } from './role'

type Dollar = any
type Tok = { w: string; quoted: boolean } | { op: string }

// Just enough of a shell reader to know which words are commands: quotes, comments, heredocs, operators and brackets.
// With `sub` it reads a Bash `$( ... )` and stops after its closing bracket; the second value is where it stopped.
function tokens(s: string, ps: boolean, from = 0, sub = false): [Tok[], number] {
  const out: Tok[] = []
  const heredocs: string[] = []
  const esc = ps ? '`' : '\\'
  let word = '', quoted = false, has = false, i = from, open = 0
  const flush = () => { if (has) out.push({ w: word, quoted }); word = ''; quoted = has = false }
  // A `$( ... )` stays part of its word: it runs in a subshell. One that names a worktree is emptied, so only the text around it counts.
  const subst = () => {
    const end = tokens(s, ps, i + 2, true)[1], text = s.slice(i, end)
    word += /worktrees/i.test(text) ? '$()' : text
    has = true
    i = end
  }
  while (i < s.length) {
    const c = s[i]!, two = s.slice(i, i + 2)
    if (ps && (two === "@'" || two === '@"') && /^\r?\n/.test(s.slice(i + 2))) {
      const end = s.indexOf(`\n${two[1]}@`, i + 2)
      word += end < 0 ? s.slice(i + 2) : s.slice(i + 2, end)
      quoted = has = true
      i = end < 0 ? s.length : end + 3
    } else if (ps && two === '<#') {
      const end = s.indexOf('#>', i + 2)
      i = end < 0 ? s.length : end + 2
    } else if (c === "'" || c === '"') {
      if (!has) quoted = true // a word that starts with a quote is never a command name
      has = true
      for (i++; i < s.length && s[i] !== c;) {
        if (c === '"' && s[i] === esc && (s[i + 1] === '"' || (!ps && s[i + 1] === '$'))) i++
        else if (c === '"' && !ps && s.startsWith('$(', i)) { subst(); continue }
        word += s[i++]
      }
      i++
    } else if (c === esc && /^\r?\n/.test(s.slice(i + 1))) {
      i += s[i + 1] === '\r' ? 3 : 2
    } else if (!ps && c === '\\' && /[\s'"\\;&|()<>{}#$`*?!]/.test(s[i + 1] ?? '')) {
      // Escapes the next character; before a letter or a dot it stays, as part of a Windows path.
      word += s[i + 1]
      has = true
      i += 2
    } else if (!ps && two === '$(') {
      subst()
    } else if (c === '&' && (s[i - 1] === '>' || s[i - 1] === '<' || s[i + 1] === '>')) {
      word += c // a redirect such as 2>&1, not an operator
      has = true
      i++
    } else if (c === '#' && !has) {
      while (i < s.length && s[i] !== '\n') i++
    } else if (!ps && two === '<<' && s[i + 2] !== '<' && s[i - 1] !== '<') {
      const m = /^<<-?[ \t]*(['"]?)\\?([A-Za-z_][\w.-]*)\1/.exec(s.slice(i))
      if (m) heredocs.push(m[2]!)
      flush()
      i += m ? m[0].length : 2
    } else if (c === '$' && s[i + 1] === '{') {
      const end = s.indexOf('}', i)
      word += s.slice(i, end < 0 ? s.length : end + 1)
      has = true
      i = end < 0 ? s.length : end + 1
    } else if (c === '\n') {
      flush()
      out.push({ op: ';' })
      i++
      // The bodies of the heredocs opened on this line are text, not commands.
      while (heredocs.length && i < s.length) {
        const end = s.indexOf('\n', i)
        if (s.slice(i, end < 0 ? s.length : end).trim() === heredocs[0]) heredocs.shift()
        i = end < 0 ? s.length : end + 1
      }
    } else if (';&|(){}'.includes(c)) {
      flush()
      if (sub && c === '(') open++
      else if (sub && c === ')' && open-- === 0) return [out, i + 1]
      const op = two === '&&' || two === '||' || two === '|&' ? two : c
      out.push({ op })
      i += op.length
    } else if (c === ' ' || c === '\t' || c === '\r') {
      flush()
      i++
    } else {
      word += c
      has = true
      i++
    }
  }
  flush()
  return [out, i]
}

const INTO = /(^|\/)\.claude\/worktrees\/[^/]/i
const BASH_CD = ['cd', 'pushd', 'chdir']
const PS_CD = [...BASH_CD, 'set-location', 'sl', 'push-location']
const PUSH = ['pushd', 'push-location']
const KEYWORDS = ['then', 'do', 'else', 'elif', 'if', 'while', 'until', '!', 'builtin', 'command']
const FLAG = /^(-[A-Za-z-]*(:|$)|\/d$)/i
// PowerShell parameters whose next word is their value, not the folder.
const VALUED = /^-(erroraction|ea|errorvariable|ev|warningaction|wa|informationaction|stackname)$/i
const PATH_CMDLET = /^(join|resolve|convert)-path$/i
const ABSOLUTE = /^([\\/~$]|[A-Za-z]:)/

// Forward slashes, `..` resolved, and Git Bash's /c/ as c:/.
function norm(path: string): string {
  const out: string[] = []
  for (const part of path.split('\\').join('/').replace(/^\/([a-z])(\/|$)/i, '$1:/').split('/')) {
    if (part === '..' && out.length && !['', '..'].includes(out[out.length - 1]!)) out.pop()
    else if (part !== '.' && (part !== '' || !out.length)) out.push(part)
  }
  return out.join('/')
}

// Bash runs a whole `a && b &` list in a subshell.
function inBackground(t: Tok[], from: number): boolean {
  let depth = 0
  for (let i = from + 1; i < t.length; i++) {
    const a = t[i]!
    if (!('op' in a)) continue
    if (a.op === '(' || a.op === '{') depth++
    else if (a.op === ')' || a.op === '}') depth--
    else if (depth <= 0 && (a.op === '&' || a.op === ';')) return a.op === '&'
  }
  return false
}

// PowerShell's safe form: a later `finally { ... Pop-Location ... }` puts the folder back.
function popsLater(t: Tok[], from: number): boolean {
  for (let i = from; i < t.length; i++) {
    const a = t[i]!, b = t[i + 1]
    if (!('w' in a) || a.w.toLowerCase() !== 'finally' || !b || !('op' in b) || b.op !== '{') continue
    for (let j = i + 2; j < t.length; j++) {
      const x = t[j]!
      if ('op' in x) { if (x.op === '}') break } else if (['pop-location', 'popd'].includes(x.w.toLowerCase())) return true
    }
  }
  return false
}

// The folder a command would move the session into, or null. `own` is the session's root when that is itself a worktree.
function target(command: string, ps: boolean, own: string): string | null {
  const t = tokens(command, ps)[0]
  const vars = new Map<string, string>()
  const fill = (w: string) => w.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (all, n) => vars.get(ps ? n.toLowerCase() : n) ?? all)
  const assign = (n: string, v: string) => vars.set(ps ? n.toLowerCase() : n, fill(v))
  // The word at `j`, or what PowerShell's Join-Path and the like make of the words after it.
  const value = (j: number): string | null => {
    let a = t[j]
    if (ps && a && 'op' in a && a.op === '(') a = t[++j]
    if (!a || !('w' in a)) return null
    if (!ps || a.quoted || !PATH_CMDLET.test(a.w)) return a.w
    const parts: string[] = []
    for (j++; j < t.length; j++) {
      const b = t[j]!
      if ('op' in b) break
      if (!b.quoted && b.w.startsWith('-')) { if (VALUED.test(b.w)) j++ } else parts.push(fill(b.w))
    }
    return parts.join('/')
  }
  // Where earlier folder changes in this command went, for `cd a && cd b`.
  let at = ''
  const stack: string[] = []
  let depth = 0, start = true
  for (let i = 0; i < t.length; i++) {
    const x = t[i]!
    if ('op' in x) {
      // Only Bash isolates `( ... )`; in PowerShell the folder change stays.
      if (x.op === '(') depth++
      else if (x.op === ')') depth = Math.max(0, depth - 1)
      start = true
      continue
    }
    if (!start) continue
    start = false
    const next = t[i + 1]
    const set = (ps ? /^\$([A-Za-z_]\w*)=(.*)$/s : /^([A-Za-z_]\w*)=(.*)$/s).exec(x.w)
    if (ps && /^\$[A-Za-z_]\w*$/.test(x.w) && next && 'w' in next && next.w === '=') {
      const v = value(i + 2)
      if (v !== null) assign(x.w.slice(1), v)
    } else if (set) {
      assign(set[1]!, (ps && !set[2] ? value(i + 1) : null) ?? set[2]!)
      start = !ps
    } else if (!ps && !x.quoted && x.w === 'for' && next && 'w' in next) {
      const items: string[] = []
      for (let j = i + 3; j < t.length; j++) { const a = t[j]!; if ('op' in a) break; items.push(a.w) }
      const item = items.find((w) => INTO.test(norm(fill(w)))) ?? items[0]
      if (item !== undefined) assign(next.w, item)
    } else if (!x.quoted && (KEYWORDS.includes(x.w) || x.w === 'export')) {
      start = true
    } else {
      const name = ps ? x.w.toLowerCase() : x.w
      if (x.quoted || (!ps && depth > 0)) continue
      if (name === 'popd' || (ps && name === 'pop-location')) at = stack.pop() ?? ''
      if (!(ps ? PS_CD : BASH_CD).includes(name)) continue
      let dir: string | null = null
      for (let j = i + 1; j < t.length && dir === null; j++) {
        const a = t[j]!
        if ('op' in a) {
          if (ps && a.op === '(') dir = value(j)
          break
        }
        const flag = !a.quoted && FLAG.exec(a.w)
        if (!flag) dir = value(j)
        else if (flag[2] === ':' && a.w.length > flag[0].length) dir = a.w.slice(flag[0].length)
        else if (ps && VALUED.test(a.w)) j++
      }
      if (!ps && inBackground(t, i)) continue
      if (PUSH.includes(name)) stack.push(at)
      if (dir === null) { at = ''; continue }
      const path = fill(dir)
      at = at && !ABSOLUTE.test(path) ? `${at}/${path}` : path
      let to = norm(at)
      if (own && `${to}/`.toLowerCase().startsWith(`${own}/`.toLowerCase())) to = to.slice(own.length + 1)
      if (INTO.test(to) && !(ps && PUSH.includes(name) && popsLater(t, i))) return at
    }
  }
  return null
}

export function cdReason(tool: string, command: unknown, cwd = ''): string | null {
  if (tool !== 'Bash' && tool !== 'PowerShell') return null
  try {
    // A session that was started in a worktree of its own may move around in it; a pack's worktree is stripped by rootOf.
    const own = /^.*\/\.claude\/worktrees\/[^/]+/i.exec(norm(rootOf(cwd)))?.[0] ?? ''
    const dir = target(String(command ?? ''), tool === 'PowerShell', own)
    if (dir === null) return null
    const form = tool === 'Bash' ? `(cd "${dir}" && <command>)` : `Push-Location "${dir}"; try { <command> } finally { Pop-Location }`
    return `bloodhound: that would move your session into a worktree, and then you can start no more packs.\nUse ${form}, or git -C <worktree> and absolute paths.`
  } catch {
    return null // a parser fault must never block commands
  }
}

// Only for the alpha: every other role passes through.
export async function onGuard($: Dollar, e: any, next: any) {
  if ((await getRole($)).role !== 'alpha') return next(e)
  const cwd = await Promise.resolve().then(() => $.session.cwd()).then(String, () => '')
  const reason = cdReason(e.tool, e.command, cwd)
  return reason ? { deny: reason } : next(e)
}
