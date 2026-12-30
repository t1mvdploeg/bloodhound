#!/usr/bin/env node
// node report.mjs <input.json> [--out <file.pdf>] [--sources numbers|apa]
// The input is described in ../references/input.md. BLOODHOUND_BROWSER=<path> picks the browser.
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { resolve, extname, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { load, coverMeasure, mayPass, arrange } from './pages.mjs'
import { findBrowser, withBrowser, places, TOP, BOTTOM } from './print.mjs'
import { need, Refusal } from './util.mjs'

const GAP = 40, TRIES = 30, SCRAP = 30

// A last page with a few lines on it (under 3 cm) looks like a mistake: start a new page a little earlier, at the nearest place that gives it more.
export const noScrap = async (state, p, look) => {
  const short = q => q.count > 1 && q.at.end.page === q.count && q.at.end.mm - TOP < SCRAP
  if (!short(p)) return { state, p }
  const marks = Object.keys(p.at).filter(k => k.startsWith('s-')).map(k => +k.slice(2)).sort((a, b) => b - a)
  for (const n of marks.slice(0, 6)) {
    const q = await look({ ...state, breakBefore: n })
    if (q.count === p.count && !short(q)) return { state: { ...state, breakBefore: n }, p: q }
  }
  return { state, p }
}

// The room left below the last block of each page. A page that a block runs on from (a long table) is full.
export const gaps = q => {
  const out = {}
  for (const [k, v] of Object.entries(q.at)) if (k.startsWith('e-') || k === 'end') out[v.page] = Math.min(out[v.page] ?? 999, BOTTOM - v.mm)
  for (const [k, v] of Object.entries(q.at)) if (k.startsWith('s-')) for (let page = v.page; page < (q.at['e' + k.slice(1)]?.page ?? 0); page++) delete out[page]
  return out
}

// Fills the pages. A table or chart that does not fit leaves a gap on the page before it. Then it moves one paragraph down, or one or two up, and the text fills
// the gap; the first move that makes the gaps smaller stays. `look(state)` prints and says where everything landed.
export const layout = async (chapters, hasSources, look) => {
  let state = { moves: {}, sourcesNew: false }, p = await look(state)
  // Large gaps count more than small ones; the last page may stay open.
  const waste = q => Object.entries(gaps(q)).filter(([k]) => +k < (q.at.sources?.page ?? q.at.end.page)).reduce((x, [, v]) => x + Math.max(0, v - 15) ** 2, 0)
  for (const tried = new Set(); tried.size < TRIES;) {
    const g = gaps(p)
    let n = 0, stuck
    for (const c of chapters) arrange(c, state.moves).forEach((b, j, list) => {
      const from = p.at['s-' + ++n], before = p.at['s-' + (n - 1)], i = c.blocks.indexOf(b), key = c.anchor + i
      if (stuck || !j || !from || !before || from.page <= before.page || !(g[from.page - 1] > GAP * .6) || tried.has(key) || state.moves[c.anchor]?.[i]) return
      const steps = [mayPass(b, list[j + 1]) && 1, mayPass(b, list[j - 1]) && list[j - 2]?.p && -1, mayPass(b, list[j - 1]) && mayPass(b, list[j - 2]) && list[j - 3]?.p && -2].filter(Boolean)
      if (steps.length) stuck = { c, i, key, steps }
    })
    if (!stuck) break
    tried.add(stuck.key)
    const options = await Promise.all(stuck.steps.map(async step => {
      const moves = { ...state.moves, [stuck.c.anchor]: { ...state.moves[stuck.c.anchor], [stuck.i]: step } }
      return { moves, q: await look({ ...state, moves }) }
    }))
    const best = options.sort((a, b) => waste(a.q) - waste(b.q))[0]
    if (waste(best.q) < waste(p) * .98) { state = { ...state, moves: best.moves }; p = best.q }
  }
  // The sources start on a new page when they do not fit on what is left of this one. A list longer than a page breaks anyway: it starts here when at least 90 mm is left.
  if (hasSources && p.at.end.page > p.at.sources.page) {
    const next = await look({ ...state, sourcesNew: true })
    if (next.at.end.page === next.at.sources.page || BOTTOM - p.at.sources.mm < 90) { state = { ...state, sourcesNew: true }; p = next }
  }
  return { state, p, gaps: gaps(p) }
}

export const checkWidth = q => need(q.probe, 'report', 'something is wider than the page, so the browser shrank everything; shorten the longest word or table cell')
// `first`: the print the page numbers were taken from. `last`: the print with the numbers in.
export const checkPages = (doc, first, last) => {
  checkWidth(last)
  need(last.at.summary.page === 3, 'contents and method', 'must fit on one page; shorten "method" or the chapter titles')
  need(last.at[doc.chapters[0].anchor].page === 4, 'summary', 'must fit on one page; shorten it')
  for (const id of ['summary', ...doc.chapters.map(c => c.anchor), ...doc.hasSources ? ['sources'] : []]) need(last.at[id]?.page === first.at[id]?.page, 'contents', `the page number of "${id}" moved while the numbers were filled in`)
  need(last.count === first.count, 'report', 'the number of pages changed in the last print')
}

const pdfOf = async (doc, browser) => withBrowser(browser, async ({ print, dom }) => {
  if (doc.kind === 'release') {
    const see = async s => places(await print(doc.render({ ...s, probe: true })))
    const { state } = await noScrap({}, await see({}), see)
    const pdf = await print(doc.render(state))
    checkWidth(places(pdf))
    return { pdf, pages: places(pdf).count, notes: [] }
  }
  if (doc.kind === 'brief') {
    const seen = places(await print(doc.render({ probe: true })))
    checkWidth(seen)
    need(seen.count === 1, 'report', `a brief is one page and this is ${seen.count}; cut what the reader can do without`)
    return { pdf: await print(doc.render()), pages: 1, notes: [] }
  }
  const found = (await dom(coverMeasure(doc.cover))).match(/\[\[(.*)\]\]/s)
  if (!found) throw new Error('the browser did not measure the cover')
  const fit = JSON.parse(decodeURIComponent(found[1]))
  need(!fit.error, 'cover', fit.error)
  // Page numbers are filled with a placeholder of the same width in the test prints.
  const blank = new Proxy({}, { get: () => ({ page: '00' }) })
  const see = async s => places(await print(doc.render({ ...s, fit, probe: true, pages: blank })))
  const filled = await layout(doc.chapters, doc.hasSources, see)
  const { state, p } = await noScrap(filled.state, filled.p, see)
  const pdf = await print(doc.render({ ...state, fit, pages: p.at }))
  const last = places(pdf)
  checkPages(doc, p, last)
  const notes = Object.entries(gaps(p)).filter(([k, v]) => +k < last.count && +k !== (p.at.sources?.page ?? 0) - 1 && v >= 90).map(([k, v]) => `page ${k} has ${Math.round(v)} mm open`)
  return { pdf, pages: last.count, notes }
})

// Never over an existing file: a number is added.
export const writeNew = (file, data) => {
  const ext = extname(file), base = file.slice(0, file.length - ext.length)
  for (let n = 1; ; n++) {
    const path = n === 1 ? file : `${base}-${n}${ext}`
    try { writeFileSync(path, data, { flag: 'wx' }); return path } catch (e) { if (e.code !== 'EEXIST') throw e }
  }
}

export const main = async (argv, say = console.log) => {
  const args = [...argv], option = name => { const i = args.indexOf(name); if (i < 0) return undefined; const [, v] = args.splice(i, 2); need(v, 'report', `${name} needs a value`); return v }
  const out = option('--out'), style = option('--sources')
  need(args.length === 1, 'report', 'use: node report.mjs <input.json> [--out <file.pdf>] [--sources numbers|apa]')
  let input
  try { input = JSON.parse(readFileSync(args[0], 'utf8').replace(/^\uFEFF/, '')) } catch (e) { throw new Refusal(`report: cannot read ${args[0]}: ${e.message}`) }
  const doc = load(input, style)
  // One render before the browser starts: every check on the content runs here.
  const html = doc.render()
  const target = resolve(out ?? args[0].replace(/\.json$/i, '') + '.pdf')
  need(statSync(dirname(target), { throwIfNoEntry: false })?.isDirectory(), 'report', `--out: there is no folder ${dirname(target)}; make it first, or name a file in a folder that exists`)
  const browser = findBrowser()
  let failed = 'no Edge, Chrome or Chromium found (set BLOODHOUND_BROWSER to its path)'
  if (browser) {
    try {
      const { pdf, pages, notes } = await pdfOf(doc, browser)
      for (const n of notes) say(`note: ${n}`)
      say(`report: ${writeNew(target, pdf)} (${pages} ${pages === 1 ? 'page' : 'pages'})`)
      return
    } catch (e) {
      if (e instanceof Refusal) throw e
      failed = e.killed ? 'the browser took too long' : `the browser failed (${String(e.message).split('\n')[0].slice(0, 200)})`
    }
  }
  say(`report: no PDF, ${failed}. Open ${writeNew(target.replace(/\.pdf$/i, '') + '.html', html)} in a browser and print it to PDF.${doc.kind === 'brief' ? ' Nobody checked that it is one page: look.' : ''}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(e => {
    console.error(e instanceof Refusal ? `report: ${e.message.replace(/^report: /, '')}` : e.stack)
    process.exit(1)
  })
}
