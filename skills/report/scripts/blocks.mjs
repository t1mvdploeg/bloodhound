// The building blocks: running text, tables, figures. One writer per page set, so numbering and used sources restart with every render.
import { number, parseNumber, labelsFor } from './lang.mjs'
import { apa } from './sources.mjs'
import { chart, INK, RED, LINE } from './charts.mjs'
import { esc, need, text, array, exact } from './util.mjs'

export const JUDGE = { good: '#1A7F37', mid: '#8A5A00', bad: RED }
const ids = v => (Array.isArray(v) ? v : String(v).split(',')).map(Number)
// Amounts, dates, percentages and "Table 3" stay on one line.
const MONTHS = 'januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|January|February|March|April|May|June|July|August|September|October|November|December'
export const glue = s => s.replace(/([€$£]) (?=\d)/g, '$1\u00a0')
  .replace(new RegExp(`(\\d) (?=(${MONTHS}|procent|percent|jaar|years?|keer|euro|maanden|months)\\b)`, 'g'), '$1\u00a0')
  .replace(new RegExp(`\\b(${MONTHS}) (?=\\d)`, 'g'), '$1\u00a0')
  .replace(/\b(Tabel|Table|Figuur|Figure|factor|hoofdstuk|chapter) (?=\d)/g, '$1\u00a0')

export const writer = (input, style) => {
  const L = labelsFor(input.lang ?? 'en', input.labels), list = input.sourceList ?? []
  const A = style === 'apa' && list.length ? apa(list, L) : null
  const used = new Set()
  let tables = 0, figures = 0
  const sources = (v, where) => ids(v).map(n => {
    need(Number.isInteger(n) && n >= 1 && n <= list.length, where, `unknown source ${n}: "sourceList" has ${list.length}`)
    used.add(n)
    return n
  })
  const numbers = n => `<span class="src">${n.map(x => `<a href="#src-${x}">${x}</a>`).join(', ')}</span>`
  // Gives every set of sources its letter; the same set gets the same letter.
  const lettered = where => { const seen = []; return { of: n => { const k = n.join(','); if (!seen.includes(k)) seen.push(k); need(seen.length <= 26, where, 'more than 26 notes with sources in one table; split the table, or give the sources in "from"'); return `<sup>${String.fromCharCode(97 + seen.indexOf(k))}</sup>` }, seen } }

  // **bold** and {4,6} (sources, after the full stop). `letters`: in a table with APA a source becomes a note with a letter.
  const inline = (s, where, letters) => {
    let out = glue(esc(s)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    if (style === 'apa') return out.replace(/([.,;:]?)\{([\d, ]+)\}/g, (_, dot, n) => { const k = sources(n, where); return letters ? dot + letters.of(k) : ` <span class="cite">${A.cite(k)}</span>${dot}` })
    // The number stays on the line of the word before it, unless that word is very long.
    out = out.replace(/((?:[€$£]\u00a0)?[^\s>]{1,24})\{([\d, ]+)\}/g, (_, w, n) => `<span class="nw">${w}${numbers(sources(n, where))}</span>`)
    return out.replace(/\{([\d, ]+)\}/g, (_, n) => numbers(sources(n, where)))
  }

  // The grey line holds the note and, with numbers, the sources; there is no line when there is nothing to say.
  const caption = (kind, b, where) => {
    const from = b.from ? sources(b.from, where) : null
    const line = [b.note ? glue(esc(b.note)) : '', from && style !== 'apa' ? `${from.length > 1 ? L.sourcesShort : L.source} ${numbers(from)}` : ''].filter(Boolean).join(' ')
    const n = kind === 'table' ? ++tables : ++figures
    return `<figcaption><b>${kind === 'table' ? L.table : L.figure}\u00a0${n}. ${glue(esc(b.title))}</b>${line ? `<br><span>${line}</span>` : ''}</figcaption>`
  }
  // With APA the sources go in a note under the table or chart; `letters` are the notes to single cells.
  const note = (from, letters = []) => style === 'apa' && (from || letters.length)
    ? `<p class="note">${from ? `<i>${L.note}.</i> ${L.from} ${A.says(ids(from))}.` : ''}${letters.length ? `${from ? '<br>' : ''}${letters.map((k, i) => `<sup>${String.fromCharCode(97 + i)}</sup>\u00a0${A.says(ids(k))}.`).join(' ')}` : ''}</p>` : ''

  const judge = (v, word, where) => { need(JUDGE[v], where, `"${v}" is not a judgement; use good, mid or bad`); return `<b class="nw" style="color:${JUDGE[v]}">${esc(word ?? L[v])}</b>` }
  const score = (n, max, hit) => `<span class="score"><b>${n}</b><svg viewBox="0 0 ${max * 10} 7" role="img" aria-label="${n}/${max}"><rect width="${max * 10}" height="7" fill="${LINE}"/><rect width="${n * 10}" height="7" fill="${hit ? RED : INK}"/></svg></span>`

  // { title?, note?, from?, head?, widths?, rows: [[cells] | { cells, kind?: "sub"|"sum"|"after", of?: [row numbers], from? }] }
  const table = (b, where, { cls = '', breakable } = {}) => {
    const rows = array(b.rows, where, 'rows', 400).map((r, i) => {
      const row = Array.isArray(r) ? { cells: r } : r
      need(row && Array.isArray(row.cells), where, `row ${i + 1} is a list of cells, or { "cells": [...] }`)
      need(!row.kind || ['sub', 'sum', 'after'].includes(row.kind), where, `row ${i + 1}: "kind" is sub, sum or after`)
      return row
    })
    const cols = b.head?.length ?? rows[0].cells.length
    need(cols >= 1 && cols <= 8, where, 'a table has one to eight columns; split it')
    rows.forEach((r, i) => need(r.cells.length === cols, where, `row ${i + 1} has ${r.cells.length} cells, the table has ${cols} columns`))

    // A row that says what it is the sum of is checked, column by column.
    rows.forEach((r, i) => {
      if (!r.of) return
      const parts = array(r.of, where, 'of', rows.length).map(n => { need(Number.isInteger(n) && n >= 1 && n <= rows.length && n !== i + 1, where, `row ${i + 1}: "of" names row ${n}, which is not another row`); return rows[n - 1] })
      r.cells.forEach((cell, j) => {
        const said = parseNumber(cell, L)
        if (said === null) {
          // A total with digits that cannot be read would go unchecked. The first column holds the names.
          const digits = v => typeof v === 'string' && /\d/.test(v.replace(/\{[\d, ]+\}/g, ''))
          need(!(j || cols === 1) || !digits(cell) || !parts.some(p => typeof p.cells[j] === 'number' || digits(p.cells[j])), where, `row ${i + 1} is a sum, but "${cell}" in column ${j + 1} cannot be read as a number, so it is not checked; write only the amount (€, %, + and − are fine) and put other words in the note`)
          return
        }
        const sum = parts.reduce((x, p) => {
          const v = p.cells[j]
          if (v === null || v === undefined || v === '') return x
          const n = parseNumber(v, L)
          need(n !== null, where, `row ${i + 1} is a sum, but "${v}" in column ${j + 1} is not a number`)
          return x + n
        }, 0)
        need(Math.abs(sum - said) < .005, where, `does not add up: row ${i + 1}, column ${j + 1} says ${said}, rows ${r.of.join(', ')} make ${Math.round(sum * 100) / 100}`)
      })
    })

    const filled = j => rows.map(r => r.cells[j]).filter(v => v !== null && v !== undefined && v !== '')
    const isScore = v => typeof v === 'object' && ('score' in v || 'total' in v)
    const kind = Array.from({ length: cols }, (_, j) => { const v = filled(j); return !v.length ? '' : v.every(isScore) ? 'sc' : j && v.every(x => parseNumber(x, L) !== null) ? 'r' : '' })
    const shown = v => typeof v === 'number' ? number(v, L) : typeof v === 'object' && v ? v.word ?? (v.judge ? L[v.judge] : '') : String(v ?? '')

    let widths = b.widths
    if (widths) need(widths.length === cols && widths.every(Number.isFinite) && widths.reduce((a, w) => a + w, 0) <= 100.5, where, '"widths" is one percentage per column, together at most 100')
    else {
      const len = j => Math.max(0, ...filled(j).map(v => shown(v).length))
      const word = j => Math.max(0, ...String(b.head?.[j] ?? '').split(' ').map(w => w.length))
      const texts = kind.map((k, j) => k ? -1 : j).filter(j => j >= 0), nums = kind.filter(k => k === 'r').length
      const fixed = kind.map((k, j) => k === 'sc' ? 18 : k === 'r' ? Math.max(Math.min(18, 54 / nums), Math.max(len(j), word(j)) * 1.15 + 3) : 0)
      const rest = 100 - fixed.reduce((a, w) => a + w, 0)
      need(rest >= 0, where, 'the table is too wide for the page; use fewer columns or shorter cells')
      // A column is never narrower than its longest word.
      const least = texts.map(j => Math.max(9, Math.min(25, Math.max(word(j), ...filled(j).flatMap(v => shown(v).split(' ').map(w => w.length))) * 1.15 + 3)))
      need(rest >= least.reduce((a, w) => a + w, 0), where, 'the table is too wide for the page; use fewer columns or shorter cells')
      const weight = texts.map(j => Math.min(60, Math.max(6, len(j), word(j))))
      const share = rest - least.reduce((a, w) => a + w, 0), all = weight.reduce((a, w) => a + w, 0)
      widths = fixed.map((w, j) => texts.includes(j) ? least[texts.indexOf(j)] + share * weight[texts.indexOf(j)] / all : texts.length ? w : w * 100 / (100 - rest))
    }

    const letters = lettered(where)
    const withSource = rows.some(r => r.from)
    const cell = (v, i, j) => {
      if (v === null || v === undefined) return ''
      if (typeof v === 'number') { exact(v, where); return number(v, L) }
      if (typeof v === 'object') {
        if ('total' in v && Number.isFinite(v.total)) return `<span class="score${v.hit ? ' red' : ''}"><b>${v.total}</b></span>`
        if (isScore(v)) { const max = v.max ?? 5; need(Number.isInteger(v.score) && Number.isInteger(max) && v.score >= 0 && v.score <= max && max <= 10, where, `a score is a whole number from 0 to ${max}`); return score(v.score, max, v.hit) }
        return judge(v.judge, v.word, where)
      }
      return inline(v, where, letters)
    }
    const column = (c, j, value, td = 'td') => `<${td} class="${kind[c]}">${value}</${td}>`
    // Numbers style: the sources of single rows get their own column after the first one.
    const extra = x => withSource && style !== 'apa' ? x : ''
    const body = rows.map((r, i) => {
      const n = r.from ? sources(r.from, where) : null
      const cells = r.cells.map((v, j) => column(j, j, cell(v, i, j) + (!j && n && style === 'apa' ? letters.of(n) : '')))
      cells.splice(1, 0, extra(`<td class="src-c">${n ? numbers(n) : ''}</td>`))
      return `<tr class="${r.kind ?? ''}">${cells.join('')}</tr>`
    }).join('')
    const share = withSource && style !== 'apa' ? .84 : 1
    const colgroup = widths.map((w, j) => `<col style="width:${(w * share).toFixed(2)}%">`)
    colgroup.splice(1, 0, extra('<col style="width:16%">'))
    let head = ''
    if (b.head?.some(h => h !== '')) {
      const th = b.head.map((h, j) => column(j, j, glue(esc(h)), 'th'))
      th.splice(1, 0, extra(`<th>${esc(L.sourcesShort)}</th>`))
      head = `<thead><tr>${th.join('')}</tr></thead>`
    }
    const from = b.from ? sources(b.from, where) : null
    // A table that may be longer than a page breaks between rows; the head comes again on the next page.
    const long = breakable ?? rows.length > 22
    return `<figure class="${long ? 'long' : ''}">${b.title ? caption('table', b, where) : ''}<table class="t ${cls}"><colgroup>${colgroup.join('')}</colgroup>${head}<tbody>${body}</tbody></table>${note(from, letters.seen)}</figure>`
  }

  // { type: "options", title, names: [options], rows: [[point, [scores]]], pick?: index of the advised one, max? }
  const options = (c, where) => {
    const names = array(c.names, where, 'names', 5, 2).map(n => text(n, where, 'names')), max = c.max ?? 5
    const rows = array(c.rows, where, 'rows', 12).map(r => { need(Array.isArray(r) && Array.isArray(r[1]) && r[1].length === names.length, where, 'every row is [point, [one score per option]]'); return r })
    const totals = names.map((_, i) => rows.reduce((x, r) => x + r[1][i], 0))
    const share = 72 / Math.max(4, names.length)
    return table({ ...c, head: ['', ...names], widths: [100 - names.length * share, ...names.map(() => share)], rows: [
      ...rows.map(([point, s]) => ({ cells: [String(point), ...s.map((n, i) => ({ score: n, max, hit: i === c.pick }))] })),
      { kind: 'sum', cells: [L.total, ...totals.map((total, i) => ({ total, hit: i === c.pick }))] },
    ] }, where, { cls: 'opt' })
  }

  const figure = (c, where) => {
    text(c?.title, where, 'title')
    if (c.type === 'options') return options(c, where)
    const body = chart(c, L, where)
    return `<figure>${caption('figure', c, where)}${body}${note(c.from ? sources(c.from, where) : null)}</figure>`
  }

  const bullets = (items, where) => `<ul>${array(items, where, 'list', 60).map(x => `<li>${inline(text(x, where, 'list'), where)}</li>`).join('')}</ul>`
  const KINDS = ['p', 'h', 'list', 'advice', 'table', 'chart']
  const block = (b, next, where) => {
    const kind = KINDS.filter(k => b?.[k] !== undefined)
    need(kind.length === 1, where, `a block has exactly one of ${KINDS.join(', ')}`)
    switch (kind[0]) {
      case 'h': return `<h2>${inline(text(b.h, where, 'h'), where)}</h2>`
      case 'list': return bullets(b.list, `${where} (list)`)
      case 'advice': return `<p class="keep${String(b.advice).length > 500 ? ' long' : ''}"><b>${esc(L.advice)}:</b> ${inline(text(b.advice, where, 'advice'), where)}</p>`
      case 'table': return table(b.table, `${where} (table)`)
      case 'chart': return figure(b.chart, `${where} (chart)`)
      default: { const p = text(b.p, where, 'p'); return `<p class="${p.endsWith(':') || next?.list ? 'lead' : ''}${p.length > 500 ? ' long' : ''}">${inline(p, where)}</p>` }
    }
  }
  return { L, A, used, inline, list: bullets, table, block, judge }
}
