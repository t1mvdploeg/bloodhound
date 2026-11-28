// The sources file of a research pack sits next to its report: <name>.md -> <name>.sources.json.
export const sourcesPath = (report: string): string => report.replace(/\.md$/, '') + '.sources.json'

type Cell = { source?: unknown; notFound?: unknown; tried?: unknown } | undefined
const text = (v: unknown): boolean => typeof v === 'string' && v.trim() !== ''

// What still blocks `done`: one readable line per gap, never a throw.
export function sourceGaps(raw: string | null, fields: string[], path: string): string[] {
  let doc: any
  try { doc = JSON.parse((raw ?? '').replace(/^\uFEFF/, '')) } catch { return [`sources file missing or not JSON: ${path}`] }
  const items: any[] = Array.isArray(doc?.items) ? doc.items : []
  if (!items.length) return ['no items']
  return items.flatMap((it, n) => {
    const name = text(it?.name) ? it.name : `item ${n + 1}`
    return fields.flatMap((f): string[] => {
      const c: Cell = it?.values?.[f]
      if (!c || typeof c !== 'object') return [`${name}: ${f} missing`]
      if (c.notFound === true) return text(c.tried) ? [] : [`${name}: ${f} not found without what was tried`]
      return text(c.source) ? [] : [`${name}: ${f} has no source`]
    })
  })
}
