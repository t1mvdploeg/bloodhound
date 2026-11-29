// The findings file of a check pack sits next to its report: <name>.md -> <name>.findings.json.
export const findingsPath = (report: string): string => report.replace(/\.md$/, '') + '.findings.json'

export const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const
export const MAX_FINDINGS = 10

const text = (v: unknown): boolean => typeof v === 'string' && v.trim() !== ''
export const IMAGE = /\.(png|jpe?g|webp)$/i

// What still blocks `done`: one readable line per gap, never a throw.
export function findingGaps(raw: string | null, path: string, opts: { screens: boolean }): string[] {
  let doc: any
  try { doc = JSON.parse((raw ?? '').replace(/^\uFEFF/, '')) } catch { return [`findings file missing or not JSON: ${path}`] }
  const gaps: string[] = text(doc?.scope) ? [] : ['no scope']
  if (!Array.isArray(doc?.items)) gaps.push('items must be a list')
  const items: any[] = Array.isArray(doc?.items) ? doc.items : []
  if (items.length > MAX_FINDINGS) gaps.push(`more than ${MAX_FINDINGS} findings: keep the ${MAX_FINDINGS} most severe`)
  else items.forEach((it, n) => {
    const name = text(it?.id) ? it.id : `item ${n + 1}`
    for (const f of ['title', 'where', 'evidence', 'scenario']) if (!text(it?.[f])) gaps.push(`${name}: ${f} missing`)
    if (!(SEVERITIES as readonly string[]).includes(it?.severity)) gaps.push(`${name}: severity must be low, medium, high or critical`)
    if (typeof it?.confirmed !== 'boolean') gaps.push(`${name}: confirmed must be true or false`)
    if (!text(it?.confirmNote)) gaps.push(`${name}: confirmNote missing`)
    if (opts.screens && text(it?.evidence) && !IMAGE.test(it.evidence.trim())) gaps.push(`${name}: evidence is not a screenshot path`)
  })
  return gaps
}

// Backslashes to /, "." and ".." folded, drive letter lowercased. null when ".." would climb above the start; a drive, root or UNC prefix is never popped.
function norm(p: string): { pre: string; segs: string[] } | null {
  const [, pre = '', rest = ''] = /^(\/\/|[A-Za-z]:\/?|\/)?(.*)$/s.exec(p.split(String.fromCharCode(92)).join('/'))!
  const segs: string[] = []
  for (const s of rest.split('/')) {
    if (s === '..') { if (!segs.pop()) return null }
    else if (s !== '.' && s !== '') segs.push(s)
  }
  return { pre: /^[A-Za-z]:/.test(pre) ? pre.charAt(0).toLowerCase() + ':/' : pre, segs }
}

export function insideDir(file: string, dir: string): boolean {
  const f = norm(file), d = norm(dir)
  return !!f && !!d && d.segs.length > 0 && f.pre === d.pre && f.segs.length > d.segs.length && d.segs.every((s, i) => s === f.segs[i])
}

// Report folder and file segments: plain names only (no leading dot, ~ or :, no trailing dot or space, which Windows drops: `.git./x`).
export const goodSegment = (s: string): boolean => /^[A-Za-z0-9_-][A-Za-z0-9_. -]*$/.test(s) && !/[. ]$/.test(s)

// True when every segment of `file` below `dir` is a good one.
export function goodBelow(file: string, dir: string): boolean {
  const f = norm(file), d = norm(dir)
  return !!f && !!d && f.segs.slice(d.segs.length).every(goodSegment)
}
