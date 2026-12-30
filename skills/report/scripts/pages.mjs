// The page style and the two documents: the advice report and the release check.
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writer, glue, JUDGE } from './blocks.mjs'
import { numbered, checkSources } from './sources.mjs'
import { longDate, ISO, realDate, number } from './lang.mjs'
import { INK, RED, LINE } from './charts.mjs'
import { esc, need, text, array, cssString, exact, Refusal } from './util.mjs'

const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets')
const GREY = '#59636E'
// How far the running text stands in from the tables, in mm.
const IN = 20

const face = (family, file, weight, style = 'normal') => `@font-face{font-family:${family};font-weight:${weight};font-style:${style};src:url(data:font/woff2;base64,${readFileSync(join(assets, 'fonts', file)).toString('base64')}) format("woff2")}`
const drawing = mm => readFileSync(join(assets, 'header.svg'), 'utf8').replace(/width="([\d.]+)" height="([\d.]+)"/, (_, w, h) => `width="${mm / 25.4 * 96}" height="${mm / 25.4 * 96 * h / w}"`)
const hound = () => 'data:image/svg+xml;base64,' + Buffer.from(drawing(12)).toString('base64')

const TOP = `vertical-align:bottom;margin-top:8.6mm;margin-bottom:7mm;border-bottom:.6pt solid ${LINE}`
const pageRule = (image, right, left) => `@page{size:A4;margin:26mm 23mm 23mm;
@top-left{content:url("${image}");${TOP};height:10.9mm;padding-bottom:1.3mm}
@top-right{content:${cssString(right)};font:9pt/1.2 Body;color:${GREY};${TOP};height:10.4mm;padding-bottom:1.8mm}
@bottom-left{content:${cssString(left)};font:9pt Body;color:${GREY};white-space:nowrap;vertical-align:top;padding-top:6mm}
@bottom-right{content:counter(page);font:700 9pt Body;color:${INK};vertical-align:top;padding-top:6mm}}
@page cover{margin:0;@top-left{content:none}@top-right{content:none}@bottom-left{content:none}@bottom-right{content:none}}`

const STYLE = `*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font:11pt/1.4 Body,sans-serif;font-variant-numeric:lining-nums tabular-nums;font-variant-ligatures:none;color:${INK};background:#fff;overflow-wrap:break-word}
h1,h2,p,ul,figure,table{margin:0;padding:0}ul{list-style:none}a{color:inherit;text-decoration:none}
/* The text stands 20 mm in, under the chapter title; tables, charts and panels use the full 164 mm. */
h1,h2,p,ul{margin-left:${IN}mm}
p,li{text-wrap:pretty}p{margin-bottom:7pt;orphans:3;widows:3}.nw{white-space:nowrap}.red{color:${RED}}
h1,h2,.panel b,.figs b{font-family:Head;font-weight:700}h1,h2{text-wrap:balance;break-after:avoid}
h1{position:relative;font-size:22pt;line-height:1.15;margin-top:26pt;margin-bottom:8pt}h1 .n{position:absolute;left:-${IN}mm;color:${RED}}
h1.first,.new{margin-top:0}.new{break-before:page}
h2{font-size:13.5pt;line-height:1.25;margin-top:15pt;margin-bottom:5pt}
/* A paragraph under six lines cannot leave three lines on both pages, so it stays whole. */
p,li,figure,tr{break-inside:avoid}.long{break-inside:auto}.keep{border-left:2.5pt solid ${RED};padding-left:9pt;margin-top:13pt;margin-bottom:13pt}.lead{break-after:avoid}
ul{margin-bottom:7pt}li{position:relative;padding-left:12pt;margin-bottom:4pt}li::before{content:"";position:absolute;left:1pt;top:6pt;width:3.4pt;height:3.4pt;background:${RED}}
.src{font-size:8.5pt;font-weight:400;color:${GREY};position:relative;top:-3pt;line-height:0;margin-left:.5pt;white-space:nowrap}figcaption .src,.src-c .src{position:static;font-size:inherit;margin-left:0}.src-c .src{white-space:normal}
sup{font-size:8.5pt;color:${GREY};line-height:0;vertical-align:baseline;position:relative;top:-3pt;margin-left:.5pt}
figure{margin:12pt 0 15pt}figcaption{margin-bottom:6pt;line-height:1.35;break-after:avoid}figcaption span{font-size:9.5pt;color:${GREY}}
.note{margin:6pt 0 0;font-size:9pt;line-height:1.4;color:${GREY}}.note sup{top:-2.5pt;margin:0}
table{border-collapse:separate;border-spacing:0;width:100%;table-layout:fixed}
/* Whole pixels, or the browser rounds one row up and the next one down. */
.t{font-size:10pt;line-height:17px}.t th{background:${INK};color:#fff;text-align:left;vertical-align:bottom;padding:6px 8px}.t td{padding:5px 8px;vertical-align:top;border-bottom:1px solid ${LINE}}
.t .r{text-align:right}.t tr:has(+.sub) td,.t tr:has(+.sum) td,.t .sub td,.t .sum td{border-bottom-color:${INK}}.t .sub td,.t .sum td{font-weight:700}.t .sub .r,.t .sum .r{letter-spacing:-.016em}/* the bold figures are that much wider */.t .after td{border-bottom:0;color:${GREY}}
.score{display:flex;align-items:center;gap:6pt}.score b{width:15pt;text-align:right}.score svg{width:15mm;height:8px;display:block}.t .sc{padding-right:4px}
.chart{display:block;width:100%}.chart text{font:400 3.4px Body;fill:${INK}}.chart .b{font-weight:700;font-size:3.3px}.chart .v{font-weight:700;font-size:4.6px}
.keys{display:flex;flex-wrap:wrap;column-gap:14pt;font-size:9.5pt;margin:0 0 4pt}.keys span{white-space:nowrap}.keys svg{width:7pt;height:7pt;margin-right:4pt}
.panel{background:${INK};color:#fff;border-left:5pt solid ${RED};padding:13pt 16pt 14pt calc(${IN}mm - 5pt);margin:12pt 0 14pt;break-inside:avoid}.panel p{margin:0}.panel span{display:block;font-size:10pt;color:#B4BBC3}.panel b{display:block;font-size:18pt;line-height:1.2;margin:2pt 0 5pt}
.figs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));column-gap:10pt;margin-bottom:14pt}.figs b{display:block;font-size:20pt;line-height:1.2;letter-spacing:-.4pt;white-space:nowrap}.figs .hit b{color:${RED}}.figs span{display:block;font-size:9pt;line-height:1.3;color:${GREY}}
.cover{page:cover;height:297mm;background:#0A0A0A;break-after:page;overflow:hidden}.cover svg{display:block;width:210mm;height:297mm;font-family:Body;font-variant-numeric:lining-nums}
.toc td{border-bottom:1px solid ${LINE};padding:7px 0;font-size:12pt;line-height:20px;vertical-align:baseline}.toc td:first-child{width:${IN}mm;color:${RED};font-weight:700}.toc td:last-child{width:12mm;text-align:right;color:${GREY}}
.sum-p p{margin-bottom:5pt}.sum-p h2{margin-top:10pt;margin-bottom:4pt}.sum-p li{margin-bottom:3pt}.sum-p figure{margin:0}.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:10mm;margin-top:5pt}.two h2,.two ul{margin-left:0}.two ul{margin-bottom:0}.sum-p .panel p{margin:0}.sum-p .panel{margin:10pt 0 12pt}.sum-p .figs{margin-bottom:11pt}.sum-p .t td{padding:4px 8px}
.tight .t th{padding:4px 8px}.tight .t td{padding:3px 8px}.tight .panel{padding-top:10pt;padding-bottom:11pt}
.bron{font-size:9pt}.bron td{text-wrap:pretty;padding:4px 8px;overflow-wrap:anywhere}.bron td:first-child{font-weight:700;color:${RED}}
.long tbody tr:nth-last-child(-n+3),.bron tbody tr:nth-last-child(-n+3),.refs p:nth-last-child(-n+2){break-before:avoid}
h1+.bron,h1+div>.bron{margin-top:6pt}
.refs p{padding-left:10mm;text-indent:-10mm;margin-bottom:6pt;break-inside:avoid;text-wrap:wrap;overflow-wrap:anywhere}
.marks{position:absolute;left:0;top:0}.marks a{position:absolute;width:1px;height:1px}
/* Where this link lands in the PDF tells whether the browser shrank the pages because something was too wide. */
#width-probe{position:absolute;left:${IN}mm;top:0;width:1px;height:1px}`

const document_ = (title, lang, page, body, marks) => {
  const image = hound()
  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>${esc(title)}</title>
<style>
${face('Body', 'SourceSans3-Regular.ttf.woff2', 400)}
${face('Body', 'SourceSans3-It.ttf.woff2', 400, 'italic')}
${face('Body', 'SourceSans3-Semibold.ttf.woff2', 700)}
${face('Head', 'SourceSerif4-Regular.ttf.woff2', 400)}
${face('Head', 'SourceSerif4-Semibold.ttf.woff2', 700)}
${page(image)}
${STYLE}
</style></head><body><img src="${image}" alt="" style="position:absolute;width:0;height:0"><a id="width-probe" href="#width-probe"></a>${body}${marks.length ? `<div class="marks">${marks.map(x => `<a href="#${x}">.</a>`).join('')}</div>` : ''}</body></html>`
}
// The image of the hound stands in the page too: otherwise the browser can print before it is loaded.

// ---------- cover ----------
// Black, a large title in the regular weight, one hairline, the details below it and the hound as a maker's mark of 18 mm.
// Margins 24 mm, columns at 24, 66 and 150 mm; every text stands on a baseline in mm.
export const COVER = { left: 24, second: 66, third: 150, right: 186, title: 99, track: -.018, pt: .352778 }
export const coverText = input => ({
  title: array(Array.isArray(input.title) ? input.title : [input.title], 'cover', 'title', 3).map(l => text(l, 'cover', 'title')),
  sub: String(input.subtitle ?? ''), for: String(input.for ?? ''), by: String(input.by ?? ''), status: String(input.status ?? ''),
})
// Runs in the browser, because only the browser knows the widths of the letters (it goes there as source text, so it uses nothing from outside):
// the size of the title, how far each line moves left so that the ink and not the letter's box stands on the margin, and the lines of the longer texts.
export const coverFit = (c, C, width) => {
  const wrap = (s, p, most, what) => {
    const out = ['']
    for (const w of s.split(/\s+/)) { const t = (out.at(-1) + ' ' + w).trim(); if (out.at(-1) && width(t, 'Body') / 100 * p * C.pt > most) out.push(w); else out[out.length - 1] = t }
    if (out.length > 2 || out.some(l => width(l, 'Body') / 100 * p * C.pt > most)) throw what + ' does not fit in two lines'
    return out
  }
  const wide = Math.max(...c.title.map(l => width(l, 'Head') / 100 + C.track * l.length)), pt = Math.min(c.title.length > 2 ? 40 : 58, (C.right - C.left) / C.pt / wide)
  if (pt < 28) throw 'a line of the title is too long; break it into more lines, or shorten it'
  const foot = C.right - 18 - 6 - C.second
  return {
    pt, x: c.title.map(l => (-width(l, 'Head', 'ink') / 100 + (/^[OCGQcdeoqg]/.test(l) ? .01 : 0)) * pt * C.pt),
    sub: wrap(c.sub, 15, C.right - C.left, 'the subtitle'), for: wrap(c.for, 10.5, foot, '"for" (the name of the client)'), by: wrap(c.by, 10.5, foot, '"by"'), status: wrap(c.status, 10.5, foot, '"status"'),
  }
}
export const coverMeasure = c => `<!doctype html><meta charset="utf-8"><style>${face('Body', 'SourceSans3-Regular.ttf.woff2', 400)}${face('Head', 'SourceSerif4-Regular.ttf.woff2', 400)}</style><script>addEventListener('load', async () => {
await Promise.all(['Body', 'Head'].map(f => document.fonts.load('400 100px ' + f)))
const x = document.createElement('canvas').getContext('2d')
const width = (s, f, ink) => { x.font = '400 100px ' + f; const m = x.measureText(s); return ink ? m.actualBoundingBoxLeft : m.width }
let out
try { out = (${coverFit})(${JSON.stringify(c).replace(/</g, '\\u003c')}, ${JSON.stringify(COVER)}, width) } catch (e) { out = { error: String(e) } }
document.head.remove()
document.body.innerText = '[[' + encodeURIComponent(JSON.stringify(out)) + ']]'
})</script><body>`
// Without a browser: a careful estimate, for the HTML the user prints by hand.
export const coverEstimate = c => coverFit(c, COVER, (s, f, ink) => ink ? 0 : s.length * (f === 'Head' ? 55 : 50))

const cover = (L, date, c, fit) => {
  const { left, second, third, right, pt, track } = COVER, size = fit.pt * pt, lead = size * 1.12
  const t = (x, y, s, p, fill, more = '') => `<text x="${x.toFixed(3)}" y="${y.toFixed(3)}" font-size="${(p * pt).toFixed(4)}" fill="${fill}"${more}>${esc(s)}</text>`
  const foot = [[L.for, fit.for], [L.by, fit.by], [L.status, fit.status]].filter(([, v]) => v.join('')).flatMap(([k, v]) => v.map((x, i) => ({ k: i ? '' : k, x, step: i ? 5 : 7 })))
  let y = 270
  const rows = foot.toReversed().map(r => { const at = y; y -= r.step; return (r.k ? t(left, at, r.k, 10.5, '#9198A1') : '') + t(second, at, r.x, 10.5, '#FFFFFF') }).join('')
  const top = 270 - foot.slice(1).reduce((n, r) => n + r.step, 0), [, w, body] = drawing(18).match(/viewBox="0 0 (\d+) \d+"[^>]*>(.*)<\/svg>/s), k = 18 / w
  return `<section class="cover"><svg viewBox="0 0 210 297">${t(left, 30, L.kicker, 10.5, '#9198A1')}${t(third, 30, date, 10.5, '#9198A1')}
${c.title.map((l, i) => t(left - fit.x[i], COVER.title + i * lead, l, fit.pt, '#FFFFFF', ` font-family="Head" letter-spacing="${(track * size).toFixed(4)}"`)).join('')}
${c.sub ? fit.sub.map((l, i) => t(left, COVER.title + (c.title.length - 1) * lead + 16 + i * 7.5, l, 15, '#C9D1D9')).join('') : ''}
<path fill="#59636E" d="M${left} ${top - 10}H${right}v.2H${left}Z"/>${rows}
<g transform="translate(${right - 18} ${(270 - k * 18 * 2400).toFixed(3)}) scale(${k})" stroke-width="220" stroke-linejoin="round">${body.replaceAll(INK, '#C9D1D9').replaceAll(RED, '#DA3633')}</g></svg></section>`
}

// ---------- shared pieces ----------
const day = (v, L) => {
  if (!ISO.test(v)) return v
  need(realDate(v), 'report', `"date" ${v} does not exist; write it as YYYY-MM-DD`)
  return longDate(v, L)
}
// The first sentence of the conclusion is the answer, so it is set large.
const panel = (w, label, s, where) => {
  const [, head, , rest] = s.match(/^(.+?[.!?])(\s+(.*))?$/s) ?? [null, s]
  need(head.length <= 90, where, 'the first sentence is the answer and stands large; keep it under 90 characters')
  return `<div class="panel"><span>${esc(label)}</span><b>${w.inline(head, where)}</b>${rest ? `<p>${w.inline(rest, where)}</p>` : ''}</div>`
}
const figures = (w, list, where) => list?.length ? `<div class="figs">${array(list, where, 'figures', 4).map(f => {
  if (typeof f?.value === 'number') exact(f.value, where + ' (figures)')
  const value = typeof f?.value === 'number' ? number(f.value, w.L) : text(f?.value, where, 'figures.value')
  need(value.length <= 13, where, `the key figure "${value}" is too long for its column (13 characters)`)
  return `<div class="${f.hit ? 'hit' : ''}"><b>${esc(value)}</b><span>${glue(esc(f.caption))}</span></div>`
}).join('')}</div>` : ''
const limit = (v, most, field) => { need(v.length <= most, 'report', `${field} is too long for the header or footer (${most} characters)`); return v }
const plain = s => String(s).replace(/\*\*|\{[\d, ]+\}/g, '')

// ---------- the advice report ----------
export const advice = (input, style) => {
  const list = input.sourceList ?? []
  need(Array.isArray(list), 'report', '"sourceList" must be a list')
  if (list.length) checkSources(list, style)
  const c = coverText(input)
  const S = input.summary
  need(S, 'report', '"summary" is missing')
  need(input.method?.length, 'report', '"method" is missing: say how this was researched, the reader needs it')
  const chapters = array(input.chapters, 'report', 'chapters', 12).map((ch, i) => {
    text(ch?.title, `chapter ${i + 1}`, 'title')
    array(ch.blocks, `chapter ${i + 1} ("${ch.title}")`, 'blocks', 200)
    need(ch.id === undefined || /^[\w-]+$/.test(ch.id), `chapter ${i + 1}`, '"id" is letters, digits, - and _')
    return { ...ch, anchor: `c-${ch.id ?? i + 1}`, n: String(i + 1).padStart(2, '0') }
  })
  chapters.forEach((ch, i) => {
    const first = chapters.findIndex(x => x.anchor === ch.anchor)
    need(first === i, `chapter ${i + 1} ("${ch.title}")`, `has the same "id" as chapter ${first + 1}, so the contents would give a wrong page; give every chapter its own "id" (without one, its number is its id)`)
  })
  const last = list.length ? { anchor: 'sources', n: String(chapters.length + 1).padStart(2, '0') } : null

  const render = ({ moves = {}, sourcesNew = false, breakBefore, probe = false, fit = coverEstimate(c), pages } = {}) => {
    const w = writer(input, style), L = w.L
    const date = day(text(input.date, 'report', 'date'), L)
    const short = limit(input.short ?? c.title.join(' '), 70, '"short"')
    const footer = limit([c.by, date, c.status].filter(Boolean).map(s => s.replace(/\.$/, '')).join('. '), 110, '"by", "date" and "status" together')
    let marks = 0
    const markers = []
    // Every block has a start and an end mark, so the layout can see where it lands.
    const mark = (html, breaks = breakBefore === marks + 1) => {
      const n = ++marks
      if (breaks) html = onNewPage(html)
      if (!probe) return html
      markers.push(`s-${n}`, `e-${n}`)
      return html.replace(/^<(\w+)/, `<$1 id="s-${n}"`).replace(/<\/\w+>$/, m => `<a id="e-${n}"></a>${m}`)
    }
    const page = id => pages ? `<a href="#${id}">${pages[id]?.page ?? ''}</a>` : ''
    const h1 = (ch, title, cls) => `<h1 id="${ch.anchor}"${cls ? ` class="${cls}"` : ''}><span class="n">${ch.n}</span>${esc(title)}</h1>`

    const toc = [['', L.summary, 'summary'], ...chapters.map(ch => [ch.n, ch.title, ch.anchor]), ...last ? [[last.n, L.sources, 'sources']] : []]
      .map(([n, title, id]) => `<tr><td>${n}</td><td><a href="#${id}">${esc(title)}</a></td><td>${page(id)}</td></tr>`).join('')
    const how = p => {
      if (!p?.sources) return `<p>${w.inline(text(p, 'method', 'method'), 'method')}</p>`
      need(last, 'method', '{ "sources": true } needs a "sourceList"')
      return `<p>${glue(esc(style === 'apa' ? L.howApa : L.howNumbers).replace('{n}', Number(last.n)))}</p>`
    }
    const method = `<h2 style="margin-top:22pt">${esc(L.method)}</h2>${array(input.method, 'method', 'method', 20).map(how).join('')}`

    const parts = S.parts?.length ? w.table({
      head: [L.part, L.judgement, L.sentence], widths: [23, 16, 61],
      rows: array(S.parts, 'summary', 'parts', 8).map(p => {
        const ch = p.chapter === undefined ? null : chapters.find(x => x.id === p.chapter)
        need(p.chapter === undefined || ch, 'summary (parts)', `no chapter has the id "${p.chapter}"`)
        return { cells: [String(p.name), { judge: p.judge, word: p.word }, String(p.text)], chapter: ch }
      }),
    }, 'summary (parts)', { breakable: false }).replace(/<tr class=""><td class="">([^<]+)<\/td>/g, (m, name) => {
      const p = S.parts.find(x => esc(x.name) === name), ch = chapters.find(x => x.id === p?.chapter)
      return ch ? `<tr class=""><td class=""><a href="#${ch.anchor}">${name}</a></td>` : m
    }) : ''
    const side = (items, label) => items?.length ? `<div><h2>${esc(label)}</h2>${w.list(array(items, 'summary', label, 5), 'summary')}</div>` : ''
    const summary = `<section class="sum-p"><h1 class="new" id="summary">${esc(L.summary)}</h1>${S.subject ? `<p>${w.inline(S.subject, 'summary (subject)')}</p>` : ''}
${panel(w, L.conclusion, text(S.conclusion, 'summary', 'conclusion'), 'summary (conclusion)')}
${figures(w, S.figures, 'summary')}${parts}
${S.strong?.length || S.worry?.length ? `<div class="two">${side(S.strong, L.strong)}${side(S.worry, L.worry)}</div>` : ''}
${S.first ? `<h2>${esc(L.first)}</h2><p>${w.inline(S.first, 'summary (first)')}</p>` : ''}</section>`

    const body = chapters.map((ch, i) => {
      const blocks = arrange(ch, moves)
      // A heading and an announcing sentence go along to the new page.
      let at = breakBefore - marks - 1
      if (!(at >= 0 && at < blocks.length)) at = -1
      while (at > 0 && (blocks[at - 1].h || blocks[at - 1].p?.endsWith(':'))) at--
      return h1(ch, ch.title, !i || at === 0 ? 'new' : '') + blocks.map((b, j) => mark(w.block(b, blocks[j + 1], `chapter ${i + 1} ("${ch.title}"), block ${ch.blocks.indexOf(b) + 1}`), j === at && j > 0)).join('')
    }).join('')

    let refs = ''
    if (last) {
      refs = h1(last, L.sources, sourcesNew ? 'new' : '') + (input.sourcesIntro ? mark(`<p>${w.inline(input.sourcesIntro, 'sourcesIntro')}</p>`, false) : '') + (style === 'apa'
        ? `<section class="refs">${w.A.entries.map(e => mark(`<p><span id="src-${e.n}">${e.html}</span></p>`)).join('')}</section>`
        : mark(`<div>${numbered(list, L)}</div>`, false))
      list.forEach((s, i) => need(w.used.has(i + 1), `source ${i + 1} (${s.title ?? 'no title'})`, 'is never used; cite it with {n} or "from", or take it out'))
    }
    const all = `${cover(L, date, c, fit)}
<h1 class="first">${esc(L.contents)}</h1><table class="toc"><tbody>${toc}</tbody></table>${method}
${summary}${body}${refs}<a id="end"></a>`
    return document_(`${L.kicker}: ${plain(short)}`, L.lang, image => pageRule(image, short, footer), all, probe ? ['end', ...markers] : [])
  }
  return { kind: 'advice', render, chapters, cover: c, hasSources: !!last }
}

const onNewPage = html => html.replace(/^<(\w+)( class="([^"]*)")?/, (_, tag, __, cls) => `<${tag} class="${cls ? cls + ' ' : ''}new"`)

// `moves`: how many paragraphs a table or chart moves down (or up, below zero), per chapter and block.
export const arrange = (c, moves = {}) => {
  const list = [...c.blocks]
  for (const [i, n] of Object.entries(moves[c.anchor] ?? {})) {
    const step = Math.sign(n)
    for (let k = 0, at = list.indexOf(c.blocks[i]); k !== n; k += step, at += step) [list[at], list[at + step]] = [list[at + step], list[at]]
  }
  return list
}
// A table or chart may only pass a plain paragraph: no heading, no advice, no sentence that announces a list, no other table. `"fixed": true` keeps it where the writer put it.
export const mayPass = (b, other) => !!(b?.table || b?.chart) && !b.fixed && typeof other?.p === 'string' && !other.p.endsWith(':')

// ---------- the release check ----------
const STATUS = { green: ['passed', JUDGE.good], red: ['fixFirst', RED], 'not checked': ['notCheckedWord', GREY] }
const SEVERITY = ['critical', 'high', 'medium', 'low']
// The verdict is one of three fixed values, so it can be held against the parts and findings; the page shows the word of the language.
const STATE = { ready: 'ready', 'not ready': 'notReady', 'not fully checked': 'notFullyChecked' }
export const release = input => {
  const render = ({ breakBefore, probe = false } = {}) => {
    const w = writer(input, 'numbers'), L = w.L
    need(!input.sourceList?.length, 'report', 'a release check has no source list')
    const title = input.title ?? `${L.releaseCheck}: ${text(input.project, 'report', 'project')}`
    const short = limit(input.short ?? title, 70, '"short" (or "title")')
    const date = day(text(input.date, 'report', 'date'), L)
    const footer = limit([date, [input.commit && `commit ${input.commit}`, input.branch && `branch ${input.branch}`].filter(Boolean).join(', ')].filter(Boolean).join('. ').replace(/\. c/, '. C'), 110, '"date", "commit" and "branch" together')
    need(input.verdict, 'report', '"verdict" is missing')
    const state = text(input.verdict.state, 'verdict', 'state').trim().replace(/\.$/, '').toLowerCase()
    need(Object.hasOwn(STATE, state), 'verdict', '"state" is ready, not ready or not fully checked; the tool writes it in the language of the report (another language: "labels" ready, notReady, notFullyChecked), and the reason goes in "text"')

    const parts = array(input.parts, 'report', 'parts', 60).map((p, i) => {
      need(STATUS[p?.status], `part ${i + 1}`, '"status" is green, red or not checked')
      const [word, colour] = STATUS[p.status]
      return [text(p.name, `part ${i + 1}`, 'name'), { judge: colour === RED ? 'bad' : colour === JUDGE.good ? 'good' : 'mid', word: L[word] }, String(p.result ?? '')]
    })
    const partsTable = w.table({ head: [L.part, L.judgement, L.result], widths: [30, 18, 52], rows: parts }, 'parts', { breakable: parts.length > 10 })
      .replace(new RegExp(`<b class="nw" style="color:${JUDGE.mid}">`, 'g'), `<b class="nw" style="color:${GREY}">`)

    const findings = array(input.findings ?? [], 'report', 'findings', 200, 0).map((f, i) => {
      need(SEVERITY.includes(f?.severity), `finding ${i + 1}`, `"severity" is one of ${SEVERITY.join(', ')}`)
      return { title: text(f.title, `finding ${i + 1}`, 'title'), severity: f.severity, where: String(f.where ?? ''), holds: f.holds ?? f.severity !== 'low' }
    }).sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity))
    const holds = findings.filter(f => f.holds), smaller = findings.filter(f => !f.holds)
    const has = status => input.parts.some(p => p.status === status)
    need(state !== 'ready' || (!holds.length && !has('red') && !has('not checked')), 'verdict', '"state" is ready, but a part is red or not checked, or a finding holds the release; say not ready or not fully checked')
    need(holds.length || (state !== 'not ready' && !has('red')), 'verdict', 'a part is red, or "state" is not ready, but no finding holds the release; add that finding to "findings" (severity above low), or, if nothing was found and a part only did not run, mark it not checked')
    const problems = rows => w.table({ head: [L.problem, L.weight, L.place], widths: [56, 14, 30], rows: rows.map(f => [f.title, L[f.severity], f.where]) }, 'findings', { breakable: rows.length > 8 })
    const notChecked = array(input.notChecked ?? [], 'report', 'notChecked', 40, 0).map((n, i) => `<b>${w.inline(text(n?.what, `notChecked ${i + 1}`, 'what').replace(/\.$/, ''), 'notChecked')}.</b> ${w.inline(String(n.why ?? ''), 'notChecked')}`)

    // Each section heading is a place where a new page may start.
    const markers = []
    let marks = 0
    const h2 = label => {
      const n = ++marks
      markers.push(`s-${n}`)
      return `<h2${probe ? ` id="s-${n}"` : ''}${breakBefore === n ? ' class="new"' : ''}>${esc(label)}</h2>`
    }
    const body = `<section class="sum-p tight"><h1 class="first">${esc(title)}</h1>
${input.intro ? `<p>${w.inline(input.intro, 'intro')}</p>` : ''}
${panel(w, L.conclusion, `${L[STATE[state]]}. ${input.verdict.text ?? ''}`.trim(), 'verdict')}
${figures(w, input.figures, 'report')}${partsTable}
${h2(L.holds)}${holds.length ? problems(holds) : `<p>${esc(L.nothingHolds)}</p>`}
${smaller.length ? `${h2(L.smaller)}${problems(smaller)}` : ''}
${input.first ? `${h2(L.first)}<p>${w.inline(input.first, 'first')}</p>` : ''}
${notChecked.length ? `${h2(L.notChecked)}<p>${notChecked.join(' ')}</p>` : ''}<a id="end"></a></section>`
    return document_(plain(title), L.lang, image => pageRule(image, short, footer), body, probe ? ['end', ...markers] : [])
  }
  return { kind: 'release', render }
}

// ---------- the brief: exactly one page, for someone who reads it on the way in ----------
export const brief = input => {
  const list = input.sourceList ?? []
  need(Array.isArray(list), 'report', '"sourceList" must be a list')
  if (list.length) checkSources(list, 'numbers')
  const blocks = array(input.blocks, 'report', 'blocks', 30)
  const render = ({ probe = false } = {}) => {
    const w = writer(input, 'numbers'), L = w.L
    const title = text(input.title, 'report', 'title')
    const short = limit(input.short ?? title, 70, '"short" (or "title")')
    const date = day(text(input.date, 'report', 'date'), L)
    const footer = limit([input.by, date].filter(Boolean).map(s => String(s).replace(/\.$/, '')).join('. '), 110, '"by" and "date" together')
    const body = `<section class="sum-p tight"><h1 class="first">${esc(title)}</h1>
<p>${w.inline(text(input.intro, 'report', 'intro'), 'intro')}</p>${figures(w, input.figures, 'report')}
${blocks.map((b, i) => w.block(b, blocks[i + 1], `block ${i + 1}`)).join('')}
${list.length ? `<h2>${esc(L.sources)}</h2><div>${numbered(list, L)}</div>` : ''}<a id="end"></a></section>`
    list.forEach((s, i) => need(w.used.has(i + 1), `source ${i + 1} (${s.title ?? 'no title'})`, 'is never used; cite it with {n} or "from", or take it out'))
    return document_(plain(title), L.lang, image => pageRule(image, short, footer), body, probe ? ['end'] : [])
  }
  return { kind: 'brief', render }
}

export const load = (input, style) => {
  need(input && typeof input === 'object' && !Array.isArray(input), 'report', 'the input is one JSON object')
  if (input.kind === 'release') return release(input)
  if (input.kind === 'brief') return brief(input)
  if (input.kind !== 'advice') throw new Refusal('report: "kind" is "advice", "release" or "brief"')
  const s = style ?? input.sources ?? 'numbers'
  need(['numbers', 'apa'].includes(s), 'report', '"sources" is "numbers" or "apa"')
  return advice(input, s)
}
