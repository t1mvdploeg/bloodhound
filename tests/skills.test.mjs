import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8')
const skills = readdirSync(new URL('skills/', root))
const about = Object.fromEntries(skills.map(s => [s, read(`skills/${s}/SKILL.md`).match(/^description: "(.*)"\r?$/m)?.[1] ?? '']))

test('the README lists every command, and no command that is not there', () => {
  const named = new Set([...read('README.md').matchAll(/\/bloodhound:([a-z]+)/g)].map(m => m[1]))
  assert.deepEqual([...named].sort(), [...skills].sort())
})

// Commands that look alike are told apart in their descriptions: that is what decides which one runs.
test('neighbours name each other', () => {
  for (const [a, b] of [['bite', 'sniff'], ['prowl', 'sniff'], ['prowl', 'fetch'], ['stalk', 'fetch'], ['show', 'report'], ['report', 'show'], ['fetch', 'stalk'], ['sniff', 'prowl'], ['sniff', 'bite'], ['fetch', 'unleash'], ['unleash', 'fetch'], ['unleash', 'prowl'], ['unleash', 'alpha']])
    assert.match(about[a], new RegExp(`Not (?:for|to) [^.]*: use (?:[a-z]+, )*${b}\\b`), `${a} does not send the user to ${b}`)
})

// References count too: `references/x.md` in them is relative to the skill's folder, as in SKILL.md.
const texts = skills.flatMap(s => readdirSync(new URL(`skills/${s}/`, root), { recursive: true }).filter(f => f.endsWith('.md')).map(f => [s, `skills/${s}/${f.replaceAll('\\', '/')}`]))

test('every file a skill points to exists', () => {
  for (const [s, f] of texts) for (const [, p] of read(f).matchAll(/`((?:\.\.\/)*(?:[a-z]+\/)?references\/[\w-]+\.[a-z]+)`/g))
    assert.ok(existsSync(new URL(`skills/${s}/${p}`, root)), `${f}: ${p}`)
})

test('no text names a command that is not there', () => {
  for (const f of ['docs/reference.md', ...texts.map(t => t[1])]) for (const [, c] of read(f).matchAll(/\/?bloodhound:([a-z]+)/g))
    assert.ok(skills.includes(c), `${f}: bloodhound:${c}`)
})
