// node --test tests/report.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, mkdirSync, utimesSync, symlinkSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load, coverEstimate, mayPass } from '../skills/report/scripts/pages.mjs'
import { noScrap, layout, gaps, checkPages, checkWidth, writeNew, main } from '../skills/report/scripts/report.mjs'
import { findBrowser, withBrowser, places, sweep } from '../skills/report/scripts/print.mjs'
import { apa, missing } from '../skills/report/scripts/sources.mjs'
import { labelsFor, number, parseNumber } from '../skills/report/scripts/lang.mjs'
import * as demo from './report-fixtures.mjs'

const html = (input, style) => load(input, style).render()
// The body of the page, without the fonts and the hound.
const bare = s => s.replace(/<style>[\s\S]*?<\/style>/, '').replace(/data:[^"')]+/g, '')
const refuses = (input, pattern, style) => assert.throws(() => html(input, style), e => { assert.equal(e.name, 'Error'); assert.match(e.message, pattern); return true })
const source = more => ({ title: 'A study', author: 'Harbour Institute', year: 2025, kind: 'report', read: '2026-11-09', link: 'example.com/a', ...more })
// The short input with one chapter of the given blocks.
const withBlocks = (blocks, more = {}) => ({ ...demo.short(), chapters: [{ title: 'One', blocks }], ...more })
const table = (rows, more = {}) => withBlocks([{ table: { title: 'T', head: ['A', 'B'], rows, ...more } }])
const chart = c => withBlocks([{ chart: { title: 'C', ...c } }])

test('numbers follow the language, and are read back', () => {
  const nl = labelsFor('nl'), en = labelsFor('en')
  assert.equal(number(1400000.5, nl, { prefix: '€' }), '€\u00a01.400.000,5')
  assert.equal(number(-1400000, en, { prefix: '€' }), '−€1,400,000')
  assert.equal(number(12, en, { sign: true, suffix: '%' }), '+12%')
  assert.equal(parseNumber('−€ 1.520.000', nl), -1520000)
  assert.equal(parseNumber('14,2', nl), 14.2)
  assert.equal(parseNumber('1,400,000.5', en), 1400000.5)
  assert.equal(parseNumber('2027, first quarter', en), null)
})

test('both languages, and labels of the writer', () => {
  const en = bare(html(demo.short()))
  for (const s of ['lang="en"', '>Contents<', '>Summary<', 'My conclusion', 'My advice:', 'Research and advice', 'December 14, 2026']) assert.ok(en.includes(s), s)
  const nl = bare(html(demo.long()))
  for (const s of ['lang="nl"', '>Inhoud<', '>Samenvatting<', 'Mijn conclusie', 'Mijn advies:', 'Onderzoek en advies', '14 december 2026', 'Tabel\u00a01. ', 'Figuur\u00a01. ', 'Eerst oplossen']) assert.ok(nl.includes(s), s)
  const de = bare(html({ ...demo.short(), lang: 'de', labels: { contents: 'Inhalt', summary: 'Zusammenfassung' } }))
  assert.ok(de.includes('lang="de"') && de.includes('>Inhalt<') && de.includes('>Zusammenfassung<'))
})

test('user text is escaped everywhere and loads nothing', () => {
  const nasty = '<script>alert(1)</script> "quoted" & \'single\' @@summary@@ <img src=https://example.com/x.png>'
  const input = { ...demo.short(), by: '"><script>', short: '</style><script>x', for: nasty.slice(0, 40), sourceList: [source({ title: nasty, author: nasty, link: 'example.com/"\'&@@x@@' })] }
  input.summary = { subject: nasty, conclusion: `${nasty.slice(0, 40)}. ${nasty}`, strong: [nasty] }
  input.chapters = [{ title: nasty, blocks: [{ h: nasty }, { p: `${nasty} ${'x'.repeat(300)}.{1}` }, { list: [nasty] }, { advice: nasty }, { table: { title: nasty, note: nasty, head: [nasty, 'b'], rows: [[nasty, nasty]] } }] }]
  for (const style of ['numbers', 'apa']) {
    const out = html(input, style)
    assert.doesNotMatch(out, /<script|<img src=(?!"data:)|@@|<\/style>[\s\S]*<\/style>/i)
    assert.match(out, /&lt;script&gt;/)
    assert.doesNotMatch(bare(out), /<(img|script|iframe|link|object)\b[^>]*https?:|url\(["']?https?:/i)
  }
  const r = html(demo.release(1, { project: nasty.slice(0, 30), title: '</style><script>', intro: nasty }))
  assert.doesNotMatch(r, /<script/i)
})

test('APA: order, letters, talks, without a maker', () => {
  const p = (last, initials) => ({ last, initials }), base = { read: '2026-11-09', link: 'x.nl', kind: 'report' }
  const S = [
    { ...base, title: 'De beta', author: 'Bureau', year: 2020 }, { ...base, title: 'Alfa', author: 'Bureau', year: 2020, publisher: 'Bureau', kind: 'internal' },
    { ...base, title: 'Drie', author: [p('Aalbers', 'P.'), p('Bos', 'J.'), p('Cox', 'A.')], year: 2019, publisher: 'Uitgever' }, { ...base, title: 'Twee', author: [p('Aalbers', 'P.'), p('Bos', 'J.')], year: 2021 },
    { ...base, title: 'Register', author: 'Bureau', year: null, kind: 'web', live: true }, { ...base, title: 'Register twee', author: 'Bureau', year: null, kind: 'web', live: true },
    { ...base, title: 'Zonder maker', author: null, year: 2022 }, { author: [p('Bakker', 'C.')], kind: 'interview', read: '2026-11-24' }]
  const t = h => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'), nl = apa(S, labelsFor('nl')), en = apa(S, labelsFor('en')), list = a => a.entries.map(e => t(e.html))
  assert.equal(t(nl.cite([8, 7, 4, 3, 1, 2, 5])), '(Aalbers & Bos, 2021; Aalbers et al., 2019; C. Bakker, persoonlijke communicatie, 24 november 2026; Bureau, z.d.-a, 2020a, 2020b; Zonder maker, 2022)')
  assert.equal(t(en.cite([5, 8])), '(C. Bakker, personal communication, November 24, 2026; Bureau, n.d.-a)')
  assert.equal(t(nl.says([4, 1])), 'Aalbers en Bos\u00a0(2021) en Bureau\u00a0(2020b)')
  assert.equal(list(nl)[1], 'Aalbers, P., Bos, J., & Cox, A. (2019). Drie. Uitgever. Geraadpleegd op 9 november 2026, van https://x.nl')
  assert.equal(list(nl)[4], 'Bureau. (2020a). Alfa [Intern document]. Geraadpleegd op 9 november 2026, van https://x.nl')
  assert.equal(list(en)[2], 'Bureau. (n.d.-a). Register. Retrieved November 9, 2026, from https://x.nl')
  assert.equal(list(en)[4], 'Bureau. (2020a). Alfa [Internal document]. https://x.nl')
  assert.equal(list(nl).at(-1), 'Zonder maker. (2022). Geraadpleegd op 9 november 2026, van https://x.nl')
})

test('APA: article, book, news, web page with a date, law, more than twenty authors', () => {
  const t = h => h.replace(/<wbr>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
  const S = [
    { kind: 'article', title: 'Vissen met een nieuwe hengel', author: [{ last: 'Rooyakkers', initials: 'J.' }, { last: 'Weulen', initials: 'M.' }], year: 2020, journal: 'Justitiële Verkenningen', volume: 46, issue: 2, pages: '19-43', doi: 'doi:10.5553/x' },
    { kind: 'book', title: 'Voedingsmythes', author: [{ last: 'Katan', initials: 'M.' }], year: 2016, publisher: 'Uitgeverij Bert Bakker', doi: null, link: null },
    { kind: 'news', title: 'Kade blijft dicht', author: null, date: '2016-09-20', publisher: 'Het Parool', read: '2020-06-19', link: 'example.com/kade' },
    { kind: 'web', title: 'De alledaagse uitdagingen', author: 'Jeugdinstituut', date: '2021-01-06', read: '2021-01-17', link: 'example.com/jeugd' },
    { kind: 'law', title: 'Gezondheidswet voor dieren', date: '1992-09-24', publisher: 'Overheid.nl', read: '2020-05-27', link: 'example.com/wet' },
    { kind: 'report', title: 'Many', author: Array.from({ length: 22 }, (_, i) => ({ last: `Name${String.fromCharCode(65 + i)}`, initials: 'A.' })), year: 2024, read: '2026-11-09', link: 'example.com/many' },
  ]
  S.forEach(s => assert.deepEqual(missing(s, 'apa'), [], s.title))
  const a = apa(S, labelsFor('nl')), entry = n => t(a.entries.find(e => e.n === n).html)
  assert.equal(entry(1), 'Rooyakkers, J., & Weulen, M. (2020). Vissen met een nieuwe hengel. Justitiële Verkenningen, 46(2), 19-43. https://doi.org/10.5553/x')
  assert.equal(entry(2), 'Katan, M. (2016). Voedingsmythes. Uitgeverij Bert Bakker.')
  assert.equal(entry(3), 'Kade blijft dicht. (2016, 20 september). Het Parool. Geraadpleegd op 19 juni 2020, van https://example.com/kade')
  assert.equal(entry(4), 'Jeugdinstituut. (2021, 6 januari). De alledaagse uitdagingen. Geraadpleegd op 17 januari 2021, van https://example.com/jeugd')
  assert.equal(entry(5), 'Gezondheidswet voor dieren. (1992, 24 september). Overheid.nl. Geraadpleegd op 27 mei 2020, van https://example.com/wet')
  assert.match(entry(6), /NameS, A\., \. \. \. NameV, A\. \(2024\)/)
  assert.equal(t(a.cite([3, 5])), '(Gezondheidswet voor dieren, 1992; “Kade blijft dicht”, 2016)')
  assert.match(t(apa(S, labelsFor('en')).entries.find(e => e.n === 4).html), /\(2021, January 6\)/)
})

test('an incomplete source stops, per style; null means looked for', () => {
  assert.deepEqual(missing({ title: 'x', read: '2026-01-01', link: 'x' }, 'apa'), ['kind (one of report, web, internal, interview, article, book, news, law)'])
  assert.deepEqual(missing({ title: 'x', kind: 'report', read: '2026-01-01', link: 'x' }, 'apa'), ['author', 'year'])
  assert.deepEqual(missing({ title: 'x', author: null, year: null, kind: 'web', read: '2026-01-01', link: 'x' }, 'apa'), [])
  assert.deepEqual(missing({ kind: 'article', title: 'x', author: 'y', year: 2020 }, 'apa'), ['journal', 'doi', 'link', 'read'])
  assert.deepEqual(missing({ kind: 'news', title: 'x', author: null }, 'apa'), ['date', 'link', 'read'])
  assert.deepEqual(missing({ title: 'x' }, 'numbers'), ['publisher', 'link', 'read'])
  const bad = style => ({ ...withBlocks([{ p: 'Fact.{1}' }]), sourceList: [source(style === 'apa' ? { year: undefined } : { read: undefined })] })
  refuses(bad('apa'), /source 1 \(A study\): missing year/, 'apa')
  refuses(bad('numbers'), /source 1 \(A study\): missing read/)
})

test('unknown and unused sources stop', () => {
  refuses({ ...withBlocks([{ p: 'Fact.{2}' }]), sourceList: [source()] }, /chapter 1 \("One"\), block 1: unknown source 2/)
  refuses({ ...withBlocks([{ p: 'Fact.' }]), sourceList: [source()] }, /source 1 \(A study\): is never used/)
  refuses(table([['a', '1']], { from: '3' }), /block 1 \(table\): unknown source 3/)
})

test('sum and sub rows are checked when they say what they add up', () => {
  const rows = total => [['a', '1,000'], ['b', 2000], { cells: ['t', total], kind: 'sum', of: [1, 2] }]
  assert.ok(html({ ...table(rows('3,000')) }))
  refuses(table(rows('3,001')), /block 1 \(table\): does not add up: row 3, column 2 says 3001, rows 1, 2 make 3000/)
  refuses(table([['a', 'many'], { cells: ['t', 3], kind: 'sum', of: [1] }]), /"many" in column 2 is not a number/)
  assert.ok(html(table([['a', 1], { cells: ['t', 5], kind: 'sum' }])))
  refuses(table([['a']]), /row 1 has 1 cells, the table has 2 columns/)
})

test('a waterfall that does not add up stops', () => {
  const c = end => ({ type: 'waterfall', start: ['From', 100], steps: [['up', 20], ['down', -50]], end: ['To', end] })
  assert.ok(html(chart(c(70))))
  refuses(chart(c(60)), /block 1 \(chart\) \(waterfall chart\): does not add up/)
})

test('charts: all five draw, and refuse what they cannot draw well', () => {
  const long = bare(html(demo.long()))
  assert.equal(long.match(/<svg class="chart"/g).length, 4)
  assert.match(long, /class="score"/)
  refuses(chart({ type: 'parts', series: ['a', 'b'], rows: [['2027', [1000, 1]]] }), /too small to hold its number; use a table/)
  refuses(chart({ type: 'zero', rows: [['a name that goes on and on and on and on and will never fit', 1]] }), /too long for the column/)
  refuses(chart({ type: 'progress', target: 1000, targetLabel: 'Need', rows: [['a', 1, 0]] }), /too small/)
  refuses(chart({ type: 'waterfall', start: ['a', 10], steps: [['b', -20]], end: ['c', -10] }), /never goes below/)
  refuses(chart({ type: 'pie' }), /unknown chart type "pie"; use one of parts, waterfall, progress, zero, or "options"/)
  refuses(chart({ type: 'zero', rows: Array.from({ length: 17 }, () => ['a', 1]) }), /"rows" must be a list of 1 to 16/)
})

test('a cover that does not fit stops', () => {
  const c = { title: ['Short'], sub: '', for: 'x', by: 'y', status: '' }
  assert.ok(coverEstimate(c).pt > 28)
  assert.throws(() => coverEstimate({ ...c, title: ['A title line that is far too long to stand on the cover'] }), /title is too long/)
  assert.throws(() => coverEstimate({ ...c, for: 'A very long name of a client '.repeat(8) }), /name of the client\) does not fit/)
  refuses({ ...demo.short(), title: ['a', 'b', 'c', 'd'] }, /"title" must be a list of 1 to 3/)
})

test('page rules: contents and summary one page each, numbers right, nothing too wide', () => {
  const doc = load(demo.short())
  const at = more => ({ probe: true, count: 5, at: { summary: { page: 3 }, 'c-1': { page: 4 }, 'c-2': { page: 4 }, 'c-3': { page: 5 }, ...more } })
  checkPages(doc, at(), at())
  assert.throws(() => checkPages(doc, at({ summary: { page: 4 } }), at({ summary: { page: 4 } })), /contents and method: must fit on one page/)
  assert.throws(() => checkPages(doc, at({ 'c-1': { page: 5 } }), at({ 'c-1': { page: 5 } })), /summary: must fit on one page/)
  assert.throws(() => checkPages(doc, at(), at({ 'c-3': { page: 4 } })), /page number of "c-3" moved/)
  assert.throws(() => checkPages(doc, at(), { ...at(), count: 6 }), /number of pages changed/)
  assert.throws(() => checkWidth({ probe: false }), /wider than the page/)
})

test('page filling moves a chart that left a gap, never past a heading or an advice', async () => {
  const chapters = [{ anchor: 'c-1', blocks: [{ p: 'a' }, { p: 'b' }, { chart: {} }] }]
  // The chart starts on the next page and leaves 100 mm; one paragraph up, it fits.
  const look = async ({ moves }) => moves['c-1']?.[2]
    ? { count: 3, at: { 's-1': { page: 1, mm: 30 }, 'e-1': { page: 1, mm: 100 }, 's-2': { page: 1, mm: 100 }, 'e-2': { page: 1, mm: 180 }, 's-3': { page: 1, mm: 180 }, 'e-3': { page: 1, mm: 270 }, end: { page: 2, mm: 40 } } }
    : { count: 3, at: { 's-1': { page: 1, mm: 30 }, 'e-1': { page: 1, mm: 100 }, 's-2': { page: 1, mm: 100 }, 'e-2': { page: 1, mm: 170 }, 's-3': { page: 2, mm: 30 }, 'e-3': { page: 2, mm: 120 }, end: { page: 2, mm: 120 } } }
  assert.deepEqual((await layout(chapters, false, look)).state.moves, { 'c-1': { 2: -1 } })
  assert.equal(mayPass({ chart: {} }, { h: 'x' }), false)
  assert.equal(mayPass({ chart: {} }, { advice: 'x' }), false)
  assert.equal(mayPass({ table: {} }, { p: 'This list:' }), false)
  assert.equal(mayPass({ table: {}, fixed: true }, { p: 'x' }), false)
  // A long table runs over pages 2 and 3: they are full.
  assert.deepEqual(gaps({ at: { 's-1': { page: 1, mm: 30 }, 'e-1': { page: 1, mm: 100 }, 's-2': { page: 2, mm: 30 }, 'e-2': { page: 4, mm: 90 } } }), { 1: 174, 4: 184 })
})

test('release check: ready with nothing, and many findings', () => {
  const none = bare(html(demo.release(0)))
  assert.match(none, /Nothing holds the release\./)
  assert.match(none, /<b>Ready\.<\/b>/)
  assert.doesNotMatch(none, /Smaller problems|class="cover"|Contents/)
  const many = bare(html(demo.release(25)))
  assert.equal(many.match(/Problem number \d+/g).length, 25)
  assert.match(many, /What holds the release[\s\S]*Smaller problems/)
  assert.match(many, /<figure class="long">/)
  const nl = bare(html({ ...demo.release(0), lang: 'nl' }))
  assert.match(nl, /Releasecontrole: Lantern Supply[\s\S]*Niets houdt de release tegen\./)
  refuses(demo.release(0, { parts: [{ name: 'x', status: 'yellow' }] }), /part 1: "status" is green, red or not checked/)
})

test('a wrong block names itself', () => {
  refuses(withBlocks([{ p: 'ok' }, { quote: 'x' }]), /chapter 1 \("One"\), block 2: a block has exactly one of/)
  refuses({ ...demo.short(), kind: 'memo' }, /"kind" is "advice", "release" or "brief"/)
})

test('the output never overwrites a file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'report-test-'))
  try {
    const file = join(dir, 'a.pdf')
    assert.deepEqual([writeNew(file, '1'), writeNew(file, '2'), writeNew(file, '3')], [file, join(dir, 'a-2.pdf'), join(dir, 'a-3.pdf')])
    assert.equal(readFileSync(file, 'utf8'), '1')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// A folder with a space and an apostrophe, as a user's folder may have.
const inFolder = async use => {
  const dir = mkdtempSync(join(tmpdir(), "report o'test "))
  try { await use(dir) } finally { rmSync(dir, { recursive: true, force: true }) }
}
const run = async (dir, name, input, ...more) => {
  const file = join(dir, `${name}.json`), said = []
  writeFileSync(file, JSON.stringify(input))
  await main([file, ...more], s => said.push(s))
  return said.join('\n')
}

test('without a browser: the HTML is written and one line says why', () => inFolder(async dir => {
  const before = process.env.BLOODHOUND_BROWSER
  process.env.BLOODHOUND_BROWSER = join(dir, 'no-such-browser')
  try {
    const said = await run(dir, 'r', demo.short())
    assert.match(said, /^report: no PDF, no Edge, Chrome or Chromium found.*print it to PDF\.$/)
    assert.ok(existsSync(join(dir, 'r.html')) && !existsSync(join(dir, 'r.pdf')))
    await assert.rejects(run(dir, 'bad', { kind: 'memo' }), /"kind"/)
    // A program that is no browser: the same way out.
    process.env.BLOODHOUND_BROWSER = process.execPath
    assert.match(await run(dir, 'broken', demo.short()), /^report: no PDF, the browser failed .*print it to PDF\.$/)
  } finally { if (before === undefined) delete process.env.BLOODHOUND_BROWSER; else process.env.BLOODHOUND_BROWSER = before }
}))

const browser = findBrowser()
test('a real print of a short and a long input', { skip: browser ? false : 'no Edge, Chrome or Chromium on this machine', timeout: 600_000 }, () => inFolder(async dir => {
  // Its own temp folder: another run on this machine must not be counted.
  const temp = join(dir, 'temp'), old = ['TEMP', 'TMP', 'TMPDIR'].map(k => [k, process.env[k]])
  mkdirSync(temp)
  for (const [k] of old) process.env[k] = temp
  try {
  const left = () => readdirSync(temp).filter(f => f.startsWith('bloodhound-report-')).length
  for (const [name, input, least] of [['short', demo.short(), 4], ['long', demo.long(), 10], ['release', demo.release(25), 2]]) {
    assert.match(await run(dir, name, input), /report: .*\.pdf \(\d+ pages?\)/)
    const pdf = readFileSync(join(dir, `${name}.pdf`)), text = pdf.toString('latin1')
    assert.ok(places(pdf).count >= least, `${name} has ${places(pdf).count} pages`)
    // No path of this machine in the file.
    assert.doesNotMatch(text, /file:\/\/|report%20o|report o'test/)
  }
  // Something wider than the page: the browser shrinks everything, and the PDF shows it.
  await withBrowser(browser, async ({ print }) => {
    const page = load(demo.release(0)).render()
    assert.equal(places(await print(page)).probe, true)
    assert.equal(places(await print(page.replace('</body>', '<div style="width:400mm;height:1mm"></div></body>'))).probe, false)
  })
  await assert.rejects(withBrowser(browser, async () => { throw new Error('stop') }), /stop/)
  assert.equal(left(), 0, 'the temporary profile is removed, also after an error')
  } finally { for (const [k, v] of old) if (v === undefined) delete process.env[k]; else process.env[k] = v }
}))

test('a report says how it was researched', () => refuses({ ...demo.short(), method: [] }, /"method" is missing/))

test('a last page with only a few lines is avoided', async () => {
  const q = (mm, count = 3) => ({ count, at: { 's-1': {}, 's-2': {}, 's-3': {}, end: { page: count, mm } } })
  const tried = []
  const look = async s => { tried.push(s.breakBefore); return q(s.breakBefore === 2 ? 80 : 40) }
  assert.equal((await noScrap({}, q(40), look)).state.breakBefore, 2)
  assert.deepEqual(tried, [3, 2])
  assert.deepEqual((await noScrap({}, q(90), look)).state, {})
  // The forced break takes the heading and the announcing sentence along.
  const forced = bare(load(demo.short()).render({ breakBefore: 14 }))
  assert.match(forced, /<h2 class="new">What was looked at<\/h2>/)
})

test('no value of the input becomes markup', () => {
  const x = '<img src=x>'
  refuses({ ...withBlocks([{ p: 'Fact.{1}' }]), sourceList: [source({ year: x })] }, /year is a number/, 'apa')
  refuses(table([['a', { total: x }]]), /a score is a whole number/)
  refuses(table([['a', { score: 1, max: '5' }]]), /a score is a whole number/)
  refuses(table([['a', 'b']], { widths: ['50', x] }), /"widths"/)
  refuses({ ...demo.short(), labels: { retrieved: x } }, /a label is plain text/)
  refuses({ ...demo.short(), lang: x }, /language code/)
})

test('the examples in references/input.md are accepted', () => {
  const doc = readFileSync(new URL('../skills/report/references/input.md', import.meta.url), 'utf8')
  const examples = [...doc.matchAll(/```json\r?\n([\s\S]*?)```/g)].map(m => JSON.parse(m[1]))
  assert.deepEqual(examples.map(e => e.kind), ['advice', 'release', 'brief'])
  for (const e of examples) assert.ok(html(e))
  assert.ok(html(examples[0], 'apa'))
})

const hasPdftotext = !spawnSync('pdftotext', ['-v']).error
test('the page numbers in the contents are those of the printed PDF', { skip: !browser ? 'no browser' : !hasPdftotext && 'no pdftotext (Poppler) to read the PDF with', timeout: 600_000 }, () => inFolder(async dir => {
  const input = demo.long()
  await run(dir, 'r', input)
  const page = n => execFileSync('pdftotext', ['-f', String(n), '-l', String(n), '-layout', '-enc', 'UTF-8', join(dir, 'r.pdf'), '-'], { encoding: 'utf8' })
  const contents = page(2)
  for (const title of ['Samenvatting', ...input.chapters.map(c => c.title), 'Bronnen']) {
    const n = Number(contents.match(new RegExp(`${title} +(\\d+) *$`, 'm'))?.[1])
    assert.ok(n > 2, `no page number for ${title} in the contents`)
    assert.match(page(n), new RegExp(`^ *(\\d\\d +)?${title} *$`, 'm'), `${title} is not on page ${n}`)
  }
}))

test('a brief is one page, and is refused when it is more', { skip: browser ? false : 'no browser', timeout: 120_000 }, () => inFolder(async dir => {
  const input = { kind: 'brief', lang: 'en', title: 'Harbour Bakery', date: '2026-12-14', intro: 'Two shops.{1}', blocks: [{ h: 'Ask them' }, { list: ['How many calls?'] }], sourceList: [source()] }
  assert.match(await run(dir, 'b', input), /\(1 page\)/)
  await assert.rejects(run(dir, 'c', { ...input, blocks: Array.from({ length: 30 }, () => ({ p: 'A long line about the bakery. '.repeat(20) })) }), /a brief is one page and this is \d+/)
  refuses({ ...input, intro: 'No source.' }, /never used/)
  refuses({ ...input, blocks: [] }, /"blocks"/)
}))

test('the verdict cannot contradict the parts and findings', () => {
  const r = (state, parts, findings = []) => demo.release(0, { verdict: { state }, parts: parts.map(status => ({ name: 'x', status })), findings })
  const bug = { title: 'Bug', severity: 'high' }
  refuses(r('ready', ['green', 'red'], [bug]), /verdict: "state" is ready, but/)
  refuses(r('Ready.', ['green', 'not checked']), /verdict: "state" is ready, but/)
  refuses(r('ready', ['green'], [bug]), /verdict: "state" is ready, but/)
  refuses(r('not ready', ['green']), /verdict: .*no finding holds the release/)
  refuses(r('not fully checked', ['red'], [{ ...bug, holds: false }]), /verdict: .*no finding holds the release/)
  refuses(r('Klaar', ['green']), /verdict: "state" is ready, not ready or not fully checked/)
  refuses(r('constructor', ['green']), /verdict: "state" is/)
  assert.match(bare(html(r('Not ready', ['red'], [bug]))), /<b>Not ready\.<\/b>/)
  assert.match(bare(html({ ...r('not fully checked', ['not checked']), lang: 'nl' })), /<b>Niet volledig gecontroleerd\.<\/b>/)
  assert.match(bare(html({ ...r('ready', ['green']), lang: 'de', labels: { ready: 'Bereit' } })), /<b>Bereit\.<\/b>/)
})

test('a number is never rounded without a word', () => {
  refuses(table([['rate', 1.375]]), /block 1 \(table\): 1.375 has more than two decimals.*write it as text/)
  refuses(table([['rate', 0.004]]), /two decimals/)
  refuses(demo.release(0, { figures: [{ value: 0.004, caption: 'x' }] }), /report \(figures\): 0.004 has more than two decimals/)
  refuses(chart({ type: 'zero', rows: [['a', 1.375]] }), /block 1 \(chart\) \(zero chart\): 1.375 has more than two decimals.*round it yourself/)
  assert.ok(html(table([['a', 0.1], ['b', 1234567.89], ['year', '2026']])))
  const progress = bare(html(chart({ type: 'progress', target: 1000, targetLabel: 'Need', rows: [['nearly', 999, 0]] })))
  assert.match(progress, />99%</)
})

test('a total with words is refused, not left unchecked', () => {
  const t = (part, total) => table([['Phase 1', part], { cells: ['Total 2027', total], kind: 'sum', of: [1] }])
  refuses(t(3000, 'about 3000'), /block 1 \(table\): row 2 is a sum, but "about 3000" in column 2 cannot be read/)
  refuses(t('1000 EUR', '3000 EUR'), /cannot be read/)
  assert.ok(html(t(3000, '**€3,000**.')))
  assert.ok(html(t(3000, 'see note')))
  assert.ok(html(table([['a', '', 1], { cells: ['Total', 'incl. 21% VAT', 1], kind: 'sum', of: [1] }], { head: ['A', 'B', 'C'] })))
  assert.equal(parseNumber('€ 1.000,-', labelsFor('nl')), 1000)
})

test('two chapters cannot share an anchor', () => {
  const two = (a, b) => ({ ...demo.short(), chapters: [a, b].map(id => ({ id, title: 'T', blocks: [{ p: 'x' }] })) })
  refuses(two('same', 'same'), /chapter 2 \("T"\): has the same "id" as chapter 1/)
  refuses(two('2', undefined), /chapter 2 \("T"\): has the same "id" as chapter 1/)
})

test('a link is a web address, never a path or broken text', () => {
  const doc = more => ({ ...withBlocks([{ p: 'Fact.{1}' }]), sourceList: [source(more)] })
  for (const link of ['https://example.com/a\nb', 'example.com/a b', 'example.com/<x>', 'example.com/\u0007', ' example.com']) refuses(doc({ link }), /source 1 \(A study\): "link" holds a space/)
  for (const link of ['C:\\Users\\x\\a.pdf', 'c:/a.pdf', '\\\\server\\share', 'file:///a', '/home/x/a.pdf', '~/a', './a.md', 'docs\\a.md']) refuses(doc({ link }), /"link" is a path on a machine.*"link": null/)
  for (const link of ['javascript:alert(1)', 'mailto:a@example.com', 'docs/research/a.md', 'ftp://example.com']) refuses(doc({ link }), /"link" is a web address/)
  refuses(doc({ link: 5 }), /"link"/)
  for (const d of ['10.1/a b', 'C:\\a', '10.1/<x>']) refuses(doc({ kind: 'article', journal: 'J', doi: d }), /"doi" starts with 10\./)
  for (const link of ['example.com', 'HTTPS://example.com/a', 'http://localhost:8710/x', 'www.example.com:8080/a?b=1#c']) assert.ok(html(doc({ link })), link)
  assert.ok(html(doc({ kind: 'article', journal: 'J', doi: 'doi: 10.1/x' })))
  for (const style of ['numbers', 'apa']) for (const kind of ['internal', 'report']) assert.ok(html(doc({ kind, link: null, read: undefined }), style), `${style} ${kind}`)
})

test('APA: year only first, then date, then title; "and" in running text', () => {
  const base = { read: '2026-11-09', link: 'x.nl', kind: 'web', author: 'Bureau' }
  const a = apa([{ ...base, title: 'A', date: '2025-06-01' }, { ...base, title: 'B', date: '2025-01-01' }, { ...base, title: 'Z', year: 2025 }], labelsFor('en'))
  assert.deepEqual(a.entries.map(e => e.n), [3, 2, 1])
  const two = apa([{ ...base, title: 'T', year: 2025, author: [{ last: 'Ab' }, { last: 'Cd' }] }, { ...base, title: 'U', year: 2025, author: 'Smith & Sons' }], labelsFor('en'))
  assert.equal(two.says([1, 2]).replace(/<[^>]+>/g, ''), 'Ab and Cd\u00a0(2025) and Smith &amp; Sons\u00a0(2025)')
  assert.match(two.cite([1]), /Ab &amp; Cd/)
})

test('impossible dates, too many notes and a missing folder are stopped', async () => {
  refuses(demo.release(0, { date: '2026-13-40' }), /"date" 2026-13-40 does not exist/)
  refuses({ ...withBlocks([{ p: 'Fact.{1}' }]), sourceList: [source({ read: '2026-02-30' })] }, /source 1: "?read/)
  const notes = n => ({ ...withBlocks([{ table: { title: 'T', head: ['A', 'B'], rows: Array.from({ length: n }, (_, i) => [`x.{${i + 1}}`, 'y']) } }]), sourceList: Array.from({ length: n }, (_, i) => source({ title: `S${i}`, year: 1990 + i })) })
  assert.ok(html(notes(26), 'apa'))
  refuses(notes(27), /block 1 \(table\): more than 26 notes/, 'apa')
  await inFolder(async dir => assert.rejects(run(dir, 'r', demo.short(), '--out', join(dir, 'gone', 'r.pdf')), /--out: there is no folder/))
})

test('amounts: no space after the sign in English, a space in Dutch', () => {
  for (const [lang, said] of [['en', '€17,400'], ['en-GB', '€17,400'], ['nl', '€\u00a017.400'], ['nl-NL', '€\u00a017.400']]) assert.equal(number(17400, { lang }, { prefix: '€' }), said, lang)
})

test('only old folders of a killed run are removed, and no link is followed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'report-test-'))
  try {
    const make = name => { mkdirSync(join(dir, name)); writeFileSync(join(dir, name, 'f'), ''); return join(dir, name) }
    const old = make('bloodhound-report-old'), keep = make('keep'), other = make('other-old')
    make('bloodhound-report-new')
    writeFileSync(join(dir, 'bloodhound-report-file'), '')
    symlinkSync(keep, join(dir, 'bloodhound-report-link'), 'junction')
    const then = new Date(Date.now() - 2 * 86_400_000)
    for (const p of [old, keep, other, join(dir, 'bloodhound-report-file')]) utimesSync(p, then, then)
    sweep(dir)
    assert.deepEqual(readdirSync(dir).sort(), ['bloodhound-report-file', 'bloodhound-report-link', 'bloodhound-report-new', 'keep', 'other-old'])
    assert.ok(existsSync(join(keep, 'f')))
    // Also when the link itself is old.
    sweep(dir, Date.now() + 3 * 86_400_000)
    assert.ok(existsSync(join(keep, 'f')) && readdirSync(dir).includes('bloodhound-report-link'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
