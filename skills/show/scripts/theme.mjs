// The look: that of the report, with the colours, letters and logo of the project the slides are about.
import { readFileSync, statSync } from 'node:fs'
import { join, dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { need } from '../../report/scripts/util.mjs'
import { RED, INK } from '../../report/scripts/charts.mjs'

const fonts = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'report', 'assets', 'fonts')
const HEX = /^#[0-9a-f]{6}$/i
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const light = h => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b }
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
const mix = (a, b, k) => '#' + rgb(a).map((v, i) => Math.round(v * k + rgb(b)[i] * (1 - k)).toString(16).padStart(2, '0')).join('')
// The quiet version of a text colour that can still be read.
export const quiet = (ink, paper) => { let k = .55; while (k < 1 && contrast(mix(ink, paper, k), paper) < 4.6) k += .05; return mix(ink, paper, Math.min(k, 1)) }

const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }
const FONTS = { '.woff2': 'woff2', '.woff': 'woff', '.ttf': 'truetype', '.otf': 'opentype' }
const MAX = 8e6
const embed = (file, dir, where, kinds, what) => {
  need(typeof file === 'string' && file.trim(), where, `${what} needs a "file"`)
  const type = kinds[extname(file).toLowerCase()]
  need(type, where, `${file} is no ${what} this tool can embed (${Object.keys(kinds).join(', ')})`)
  const path = resolve(dir, file), s = statSync(path, { throwIfNoEntry: false })
  need(s?.isFile() && s.size, where, `there is no ${what} ${file}`)
  need(s.size <= MAX, where, `${file} is larger than 8 MB; make it smaller first`)
  return { type, data: readFileSync(path).toString('base64') }
}
export const image = (file, dir, where) => { const { type, data } = embed(file, dir, where, IMAGES, 'image'); return `data:${type};base64,${data}` }
const face = (family, weight, { type, data }) => `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/${type};base64,${data}) format("${type}")}`

export const theme = (t, dir = '.') => {
  t ??= {}
  need(typeof t === 'object' && !Array.isArray(t), 'theme', 'is an object')
  const colour = (name, or) => { const v = t[name] ?? or; need(HEX.test(v), 'theme', `"${name}" is a colour like #1a2b3c`); return v.toLowerCase() }
  const ink = colour('ink', INK), paper = colour('paper', '#ffffff'), dark = colour('dark', '#0a0a0a'), accent = colour('accent', RED)
  const onDark = contrast('#ffffff', dark) >= contrast('#111111', dark) ? '#ffffff' : '#111111'
  need(contrast(ink, paper) >= 4.5, 'theme', `"ink" ${ink} on "paper" ${paper} is ${contrast(ink, paper).toFixed(1)}:1; text needs 4.5:1`)
  need(contrast(onDark, dark) >= 4.5, 'theme', `no text can be read on "dark" ${dark}; take a darker or lighter one`)
  const notes = []
  // A bright brand colour stays in lines and marks; text in it could not be read.
  const readable = contrast(accent, paper) >= 4.5
  if (!readable) notes.push(`the accent ${accent} is ${contrast(accent, paper).toFixed(1)}:1 on the paper: used for lines, not for text`)
  for (const [name, back] of [['paper', paper], ['dark', dark]]) if (contrast(accent, back) < 1.5) notes.push(`the accent ${accent} can hardly be seen on "${name}" ${back}: take another accent or ${name}`)
  const font = (name, or) => t[name] ? embed(t[name], dir, 'theme', FONTS, 'font') : { type: 'woff2', data: readFileSync(join(fonts, or)).toString('base64') }
  // One file per role: a bold that is not there would be faked by the browser.
  const css = [face('Head', '400 700', font('headFont', 'SourceSerif4-Regular.ttf.woff2')), face('Body', '400', font('bodyFont', 'SourceSans3-Regular.ttf.woff2'))].join('\n')
  return {
    css: `${css}\n:root{--ink:${ink};--paper:${paper};--dark:${dark};--on:${onDark};--accent:${accent};--say:${readable ? accent : ink};--quiet:${quiet(ink, paper)};--dim:${quiet(onDark, dark)};--line:${mix(ink, paper, .2)};--dline:${mix(onDark, dark, .3)}}`,
    logo: t.logo ? image(t.logo, dir, 'theme') : null, logoDark: t.logoDark ? image(t.logoDark, dir, 'theme') : null, notes,
  }
}
