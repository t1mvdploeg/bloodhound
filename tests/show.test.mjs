import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deck, kinds } from '../skills/show/scripts/slides.mjs'
import { contrast, quiet } from '../skills/show/scripts/theme.mjs'
import { main } from '../skills/show/scripts/show.mjs'
import { findBrowser, places } from '../skills/report/scripts/print.mjs'

const dir = mkdtempSync(join(tmpdir(), 'show-test-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
writeFileSync(join(dir, 'a.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const image = { file: 'a.png', alt: 'A page' }
const title = { kind: 'title', title: 'New page', for: 'The board', date: 'December 2026' }
const all = [title,
  { kind: 'statement', lead: 'It took a call.', text: 'Now it takes 20 seconds.', mark: '20 seconds' },
  { kind: 'compare', before: { title: 'Before', image, points: ['Call'] }, after: { title: 'After', image, points: ['Tap'] } },
  { kind: 'screen', image, caption: 'One page.' },
  { kind: 'numbers', items: [{ value: '20 s', caption: 'to renew' }, { value: '3', caption: 'taps' }, { value: '24/7', caption: 'open' }], note: 'Invented.' },
  { kind: 'steps', title: 'Next', items: [{ name: 'January', text: 'try it' }, { name: 'March', text: 'look back' }] },
  { kind: 'close', title: 'Questions?', contact: 'a@b.example' }]
const of = (slides, more = {}) => ({ lang: 'en', slides, ...more })
const html = (slides, more) => deck(of(slides, more), dir).render()
const refuses = (slides, pattern, more) => assert.throws(() => html(slides, more), e => { assert.equal(e.name, 'Error'); assert.match(e.message, pattern); return true })
const with_ = s => [title, s]

test('every kind draws, and the file stands on its own', () => {
  assert.deepEqual(all.map(s => s.kind).sort(), [...kinds].sort())
  const page = html(all)
  assert.equal(page.match(/<section /g).length, 7)
  assert.match(page, /<em>20 seconds<\/em>\./)
  assert.doesNotMatch(page.replace(/data:[^")]+/g, ''), /https?:|src="(?!")|url\((?!\))/)
})

test('user text is text, and only the own script may run', () => {
  const x = '<img src=x onerror=alert(1)>'
  const page = html([{ ...title, title: x }, { kind: 'statement', text: x, mark: 'onerror' }, { kind: 'close', title: '"><b>' }])
  assert.doesNotMatch(page, /<img src=x|"><b>/)
  assert.match(page, /script-src 'sha256-[A-Za-z0-9+/=]+'"/)
  assert.equal(page.match(/<script>/g).length, 1)
})

test('a wrong slide names itself', () => {
  refuses(with_({ kind: 'screen', image: { file: 'gone.png', alt: 'x' }, caption: 'c' }), /slide 2: there is no image gone\.png/)
  refuses(with_({ kind: 'screen', image: { file: 'a.png' }, caption: 'c' }), /slide 2: "alt"/)
  refuses(with_({ kind: 'statement', text: 'x'.repeat(111) }), /slide 2: "text" has 111 characters and may have 110/)
  refuses(with_({ kind: 'statement', text: 'abc', mark: 'z' }), /slide 2: "mark"/)
  refuses(with_({ kind: 'pie' }), /slide 2: "kind" is one of/)
  refuses(with_({ kind: 'numbers', items: [{ value: 20, caption: 'x' }] }), /"value" is a text/)
  refuses(with_({ kind: 'compare', before: { title: 'B', points: ['x'] }, after: { title: 'A', image, points: ['x'] } }), /both sides/)
  refuses(Array(13).fill(title), /"slides" must be a list of 2 to 12/)
  refuses([title, title], /"lang"/, { lang: '<b>' })
})

test('the theme of the project: readable or refused; a bright accent stays in the lines', () => {
  assert.ok(contrast('#000000', '#ffffff') > 20.9)
  for (const [ink, paper] of [['#1f2328', '#ffffff'], ['#ffffff', '#0a0a0a'], ['#767676', '#ffffff']]) assert.ok(contrast(quiet(ink, paper), paper) >= 4.5)
  refuses([title, title], /text needs 4\.5:1/, { theme: { ink: '#999999' } })
  refuses([title, title], /"accent" is a colour/, { theme: { accent: 'red;}' } })
  const bright = deck(of([title, title], { theme: { accent: '#ffd400', logo: 'a.png' } }), dir)
  assert.equal(bright.notes.length, 3)
  assert.ok(html([{ kind: 'statement', text: 'Hi' }, title], { theme: null }).includes('<title>Hi</title>'))
  assert.match(bright.render(), /--accent:#ffd400;--say:#1f2328/)
  assert.match(html([title, title], { theme: { logoDark: 'a.png' } }), /<div class="foot"><div><p>The board<\/p><\/div><img/)
})

const run = async (name, input) => {
  const said = []
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(input))
  await main([join(dir, `${name}.json`)], s => said.push(s))
  return said.join('\n')
}
const browser = findBrowser()
test('a real print: a page per slide, nothing overwritten, text that does not fit is refused', { skip: browser ? false : 'no Edge, Chrome or Chromium on this machine', timeout: 300_000 }, async () => {
  writeFileSync(join(dir, 'fake.png'), 'text'); writeFileSync(join(dir, 'fake.woff2'), 'text')
  writeFileSync(join(dir, 'deck2.html'), 'mine')
  await Promise.all([
    run('deck', of(all)).then(said => { assert.match(said, /deck\.html \(7 slides\)\n.*deck\.pdf \(7 pages\)/); assert.equal(places(readFileSync(join(dir, 'deck.pdf'))).count, 7) }),
    run('deck2', of([title, title])).then(said => { assert.match(said, /deck2-2\.html/); assert.equal(readFileSync(join(dir, 'deck2.html'), 'utf8'), 'mine') }),
    assert.rejects(run('wide', of([title, { kind: 'statement', text: 'W'.repeat(100) }])), /slide 2: does not fit/),
    assert.rejects(run('img', of([title, { kind: 'screen', image: { file: 'fake.png', alt: 'x' }, caption: 'c' }])), /slide 2: the browser cannot show an image/),
    assert.rejects(run('font', of([title, title], { theme: { headFont: 'fake.woff2' } })), /theme: the browser cannot read a font/),
  ])
  assert.ok(!readdirSync(dir).some(f => /^wide\.(html|pdf)$/.test(f)))
})

test('without a browser: the HTML is written, and one line says nobody checked it', async () => {
  const before = process.env.BLOODHOUND_BROWSER
  process.env.BLOODHOUND_BROWSER = join(dir, 'none')
  try { assert.match(await run('bare', of(all)), /bare\.html.*\n.*no PDF, no Edge.*look at every slide/) }
  finally { if (before === undefined) delete process.env.BLOODHOUND_BROWSER; else process.env.BLOODHOUND_BROWSER = before }
})
