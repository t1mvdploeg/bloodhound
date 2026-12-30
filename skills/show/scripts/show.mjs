#!/usr/bin/env node
// Makes slides from one JSON file: an HTML file to click through and a landscape PDF of the same slides.
import { readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { need, Refusal } from '../../report/scripts/util.mjs'
import { findBrowser, withBrowser, places } from '../../report/scripts/print.mjs'
import { writeNew } from '../../report/scripts/report.mjs'
import { deck } from './slides.mjs'

const printed = (doc, browser) => withBrowser(browser, async ({ print, dom }) => {
  // A busy machine can end the page before it measured itself: one more try.
  const measure = async () => (await dom(doc.render({ probe: true }))).match(/<title>\[\[(.*?)\]\]<\/title>/s)
  const found = await measure() ?? await measure()
  if (!found) throw new Error('the browser did not measure the slides')
  const [bad] = JSON.parse(decodeURIComponent(found[1]))
  need(bad?.[1] !== 'FONT', 'theme', 'the browser cannot read a font file of the theme; is it really a font?')
  need(bad?.[1] !== 'IMAGE', bad && `slide ${bad[0]}`, 'the browser cannot show an image; is the file really an image?')
  need(!bad, bad && `slide ${bad[0]}`, bad && `does not fit ("${bad[1]}"); shorten the text`)
  const pdf = await print(doc.render()), { count } = places(pdf)
  need(count === doc.count, 'show', `the PDF has ${count} pages for ${doc.count} slides`)
  return pdf
})

export const main = async (argv, say = console.log) => {
  const args = [...argv], at = args.indexOf('--out')
  const [, out] = at < 0 ? [] : args.splice(at, 2)
  need(args.length === 1 && (at < 0 || out), 'show', 'use: node show.mjs <input.json> [--out <name without extension>]')
  let input
  try { input = JSON.parse(readFileSync(args[0], 'utf8').replace(/^\uFEFF/, '')) } catch (e) { throw new Refusal(`show: cannot read ${args[0]}: ${e.message}`) }
  const doc = deck(input, dirname(resolve(args[0])))
  const target = resolve((out ?? args[0]).replace(/\.(json|html|pdf)$/i, ''))
  need(statSync(dirname(target), { throwIfNoEntry: false })?.isDirectory(), 'show', `--out: there is no folder ${dirname(target)}`)
  const browser = findBrowser()
  let pdf = null, failed = 'no Edge, Chrome or Chromium found (set BLOODHOUND_BROWSER to its path)'
  if (browser) {
    try { pdf = await printed(doc, browser) } catch (e) {
      if (e instanceof Refusal) throw e
      failed = e.killed ? 'the browser took too long' : `the browser failed (${String(e.message).split('\n')[0].slice(0, 200)})`
    }
  }
  for (const n of doc.notes) say(`note: ${n}`)
  say(`show: ${writeNew(`${target}.html`, doc.render())} (${doc.count} slides)`)
  say(pdf ? `show: ${writeNew(`${target}.pdf`, pdf)} (${doc.count} pages)` : `show: no PDF, ${failed}. Nobody checked whether the texts fit: look at every slide.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(e => {
    console.error(e instanceof Refusal ? `show: ${e.message.replace(/^show: /, '')}` : e.stack)
    process.exit(1)
  })
}
