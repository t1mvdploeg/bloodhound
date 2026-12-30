import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { cell } from '../skills/unleash/scripts/sources.mjs'

const SCRIPT = fileURLToPath(new URL('../skills/unleash/scripts/sources.mjs', import.meta.url))
const inFolder = (files, fn, args = []) => {
  const dir = mkdtempSync(join(tmpdir(), 'bh sources '))
  try {
    for (const [f, t] of Object.entries(files)) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), t) }
    fn(dir, spawnSync(process.execPath, [SCRIPT, dir, ...args], { encoding: 'utf8' }))
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
const doc = (values) => JSON.stringify({ items: [{ name: 'Lamp "A", big', values }] })

test('sources: one line per value, over all rounds, with what was not found', () => {
  inFolder({
    'round-1/a.sources.json': doc({ price: { value: 12, source: 'https://a.example', date: '2026-12-30' } }),
    'round-2/b.sources.json': '\uFEFF' + doc({ price: { notFound: true, tried: 'shop,\nmanual' }, colour: { value: 'grün', source: 'https://a.example' } }),
  }, (dir, r) => {
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /3 values, 1 different sources, 1 not found/)
    const csv = readFileSync(join(dir, 'sources.csv'), 'utf8')
    assert.ok(csv.startsWith('\uFEFF"report","item"'))
    assert.ok(csv.includes('"round-1/a","Lamp ""A"", big","price","12","https://a.example","2026-12-30"'))
    assert.ok(csv.includes('"shop, manual"'))
    assert.ok(csv.includes('grün'))
  })
})

test('sources: a cell that starts like a formula is text; a number stays a number', () => {
  assert.equal(cell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"')
  assert.equal(cell('@SUM(1)'), '"\'@SUM(1)"')
  assert.equal(cell('-12.5'), '"-12.5"')
  assert.equal(cell(null), '""')
})

test('sources: broken JSON or no files stops with the name, and writes nothing', () => {
  inFolder({ 'a.sources.json': '{' }, (dir, r) => { assert.equal(r.status, 1); assert.match(r.stderr, /a\.sources\.json/); assert.throws(() => readFileSync(join(dir, 'sources.csv'))) })
  inFolder({ 'x.md': '' }, (dir, r) => { assert.equal(r.status, 1); assert.match(r.stderr, /no \*\.sources\.json/) })
})

test('sources: a semicolon table for a spreadsheet with a decimal comma; another separator is refused', () => {
  const files = { 'a.sources.json': doc({ price: { value: '1,5', source: 'https://a.example' } }) }
  inFolder(files, (dir, r) => { assert.equal(r.status, 0, r.stderr); assert.ok(readFileSync(join(dir, 'sources.csv'), 'utf8').includes('"price";"1,5";"https://a.example"')) }, ['--sep', ';'])
  inFolder(files, (dir, r) => assert.equal(r.status, 1), ['--sep', '|'])
})

test('sources: a formula behind the other separator or a line break is defused, and a link still works', () => {
  assert.equal(cell('x;=cmd()'), '"x;\'=cmd()"')
  assert.equal(cell('x\n=cmd()'), '"x =cmd()"')
  assert.equal(cell('x,=cmd()', ';'), '"x,\'=cmd()"')
  assert.equal(cell('https://maps.example/@52.1,-4.9', ';'), '"https://maps.example/@52.1%2C-4.9"')
  assert.equal(cell('a; b'), '"a; b"')
})
