#!/usr/bin/env node
// Every source of a hunt in one table: node sources.mjs <folder> [--sep ";"]
// Reads all *.sources.json under the folder and writes <folder>/sources.csv, one line per item and field.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const HEAD = ['report', 'item', 'field', 'value', 'source', 'date read', 'title', 'author', 'year', 'not found: what was tried']

// A cell that starts like a formula would run in a spreadsheet: these texts come from web pages. A spreadsheet that
// expects the other separator cuts cells there, so a formula after that sign is defused too.
export const cell = (v, sep = ',') => {
  const other = sep === ',' ? ';' : ','
  const raw = (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/[\t\r\n]+/g, ' ')
  const t = raw.replace(new RegExp(`${other}(?=[\\s"]*[=+@-])`, 'g'), /^https?:/.test(raw) ? encodeURIComponent(other) : `${other}'`)
  return `"${(/^\s*[=+\-@]/.test(t) && !/^-?\d+([.,]\d+)?%?$/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`
}

export function rows(report, doc) {
  if (!Array.isArray(doc?.items)) throw new Error('no items')
  return doc.items.flatMap((it) => Object.entries(it?.values ?? {}).map(([field, c]) =>
    [report, it.name, field, c?.notFound ? '' : c?.value, c?.source, c?.date, c?.title, c?.author, c?.year, c?.notFound ? c.tried || 'not said' : '']))
}

export function collect(folder) {
  const files = readdirSync(folder, { recursive: true }).map(String).filter((f) => f.endsWith('.sources.json') && !f.split(sep).includes('node_modules')).sort()
  if (!files.length) throw new Error(`no *.sources.json under ${folder}`)
  return files.flatMap((f) => {
    const name = relative('.', f).split(sep).join('/')
    try { return rows(name.replace(/\.sources\.json$/, ''), JSON.parse(readFileSync(join(folder, f), 'utf8').replace(/^\uFEFF/, ''))) } catch (e) { throw new Error(`${name}: ${e.message}`) }
  })
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/sources.mjs')) {
  const [folder, flag, sep = ','] = process.argv.slice(2)
  try {
    if (!folder || (flag && flag !== '--sep') || ![',', ';'].includes(sep)) throw new Error('usage: node sources.mjs <folder> [--sep ";"]')
    const out = join(folder, 'sources.csv')
    const all = collect(folder)
    // The mark at the start makes a spreadsheet read it as UTF-8.
    writeFileSync(out, `\uFEFF${[HEAD, ...all].map((r) => r.map((c) => cell(c, sep)).join(sep)).join('\r\n')}\r\n`)
    console.log(`${out}: ${all.length} values, ${new Set(all.map((r) => r[4]).filter(Boolean)).size} different sources, ${all.filter((r) => r[9]).length} not found`)
  } catch (e) { console.error(`sources: ${e.message}`); process.exit(1) }
}
