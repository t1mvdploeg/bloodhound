// The charts: parts of a whole over time, waterfall, progress to a target, bars around zero. One viewBox unit is 1 mm of the 164 mm wide column.
// A label is never dropped or moved over another one: a chart that cannot hold its labels is refused, with what to use instead.
import { number } from './lang.mjs'
import { esc, need, text, array, exact, Refusal } from './util.mjs'

export const RED = '#A40E26', INK = '#1F2328', GREY = '#59636E', LINE = '#D1D9E0'
const PALE = '#9198A1', PANEL = '#F6F8FA', W = 164
const SIZE = { n: 3.4, b: 3.3, v: 4.6 }
// A careful estimate of the width of a text in Source Sans, in mm: only the browser knows it exactly.
export const wide = (s, size = SIZE.b) => size * [...String(s)].reduce((w, c) => w + (/[MWmw%@]/.test(c) ? .82 : /[ijlIftr.,:;'’!|() ]/.test(c) ? .32 : /[A-Z€+−]/.test(c) ? .6 : .52), 0)

const t = (x, y, s, { cls = '', end = false, mid = false, fill } = {}) => `<text${cls ? ` class="${cls}"` : ''} x="${x.toFixed(2)}" y="${y.toFixed(2)}"${end ? ' text-anchor="end"' : mid ? ' text-anchor="middle"' : ''}${fill ? ` style="fill:${fill}"` : ''}>${esc(s)}</text>`
const rect = (x, y, w, h, fill) => `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(0, w).toFixed(2)}" height="${h}" fill="${fill}"/>`
const svg = (h, alt, body) => `<svg class="chart" viewBox="0 0 ${W} ${h.toFixed(2)}" role="img" aria-label="${esc(alt)}">${body}</svg>`
const keys = list => `<p class="keys">${list.map(([name, fill]) => `<span><svg viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>${esc(name)}</span>`).join('')}</p>`
const num = (v, where) => { need(Number.isFinite(v), where, `"${v}" is not a number (write 1200000, not "1.200.000")`); exact(v, where, 'round it yourself and say so in "note", or use a table with the number as text'); return v }
// A rounded percentage never says "all" or "nothing" when it is not.
const percent = (part, whole) => { const p = Math.round(part / whole * 100); return p === 0 && part > 0 ? '<1' : p === 100 && part < whole ? '99' : String(p) }
const positive = (v, where) => { need(num(v, where) >= 0, where, `${v} is below zero: use a chart of type "zero", or a table`); return v }
// The width of the column with the names at the left.
const column = (names, where, most = 70, size = SIZE.n) => { const w = Math.max(...names.map(n => wide(n, size))) + 4; need(w <= most, where, `a name is too long for the column left of the bars; shorten it, or use a table`); return Math.max(13, w) }

export const CHARTS = {
  // { series: [names], rows: [[name, [values]]], red?: index of the series it is about, callout?: text under the red part of the last bar }
  parts: (c, L, where) => {
    const series = array(c.series, where, 'series', 4).map(s => text(s, where, 'series'))
    const rows = array(c.rows, where, 'rows', 8).map(r => {
      need(Array.isArray(r) && Array.isArray(r[1]) && r[1].length === series.length, where, 'every row is [name, [one value per series]]')
      return [String(r[0]), r[1].map(v => positive(v, where))]
    })
    const red = c.red ?? 0, others = [[INK, '#fff'], [LINE, INK], [GREY, '#fff'], [PALE, INK]]
    let o = 0
    const fills = series.map((_, i) => i === red ? [RED, '#fff'] : others[o++])
    const fmt = n => number(n, L, c), total = v => v.reduce((a, b) => a + b, 0)
    const most = Math.max(...rows.map(r => total(r[1])))
    need(most > 0, where, 'all values are zero')
    const left = column(rows.map(r => r[0]), where, 40), scale = (W - left - Math.max(...rows.map(r => wide(fmt(total(r[1]))))) - 3) / most, row = 9
    const body = rows.map(([name, values], r) => {
      let x = left
      const bars = values.map((n, i) => {
        if (!n) return ''
        const w = n * scale
        need(w >= wide(fmt(n)) + 2.4, where, `the part "${series[i]}" of "${name}" is too small to hold its number; use a table`)
        const out = rect(x, r * row + 1, w - .4, 6.6, fills[i][0]) + t(x + w - 1.8, r * row + 5.6, fmt(n), { cls: 'b', end: true, fill: fills[i][1] })
        x += w
        return out
      }).join('')
      return t(0, r * row + 5.6, name) + bars + t(x + 2, r * row + 5.6, fmt(total(values)), { cls: 'b' })
    }).join('')
    let under = '', h = rows.length * row
    if (c.callout) {
      const last = rows.at(-1)[1], x0 = left + last.slice(0, red).reduce((a, b) => a + b, 0) * scale, x1 = x0 + last[red] * scale - .4, w = wide(c.callout), y = rows.length * row
      need(w <= W, where, '"callout" is too long for one line')
      under = `<path d="M${x0.toFixed(2)} ${y - .6}v1.4H${Math.max(x0, x1).toFixed(2)}v-1.4" stroke="${RED}" stroke-width=".3" fill="none"/>` + t(x0 + w > W ? W : x0, y + 5, c.callout, { cls: 'b', end: x0 + w > W, fill: RED })
      h += 6
    }
    return keys(series.map((s, i) => [s, fills[i][0]])) + svg(h, rows.map(([n, v]) => `${n}: ${v.map((x, i) => `${series[i]} ${fmt(x)}`).join(', ')}`).join('; '), body + under)
  },

  // { start: [name, value], steps: [[name, change]], end: [name, value], prefix?, suffix? }
  waterfall: (c, L, where) => {
    const pair = (p, field) => { need(Array.isArray(p) && p.length === 2, where, `"${field}" is [name, value]`); return [String(p[0]), num(p[1], where)] }
    const start = pair(c.start, 'start'), end = pair(c.end, 'end'), steps = array(c.steps, where, 'steps', 10).map(s => pair(s, 'steps'))
    const sum = steps.reduce((x, [, v]) => x + v, start[1])
    need(Math.abs(sum - end[1]) < .005, where, `does not add up: ${start[1]} and the steps make ${Math.round(sum * 100) / 100}, "end" says ${end[1]}`)
    const running = steps.reduce((a, [, v]) => [...a, a.at(-1) + v], [start[1]])
    need(start[1] > 0 && Math.min(...running) >= 0, where, 'a waterfall starts above zero and never goes below it; use a table')
    const money = (v, sign) => number(v, L, { ...c, sign })
    const left = column([start[0], end[0], ...steps.map(s => s[0])], where, 75), row = 6.3, big = 9.4
    // The scale leaves room right of the highest bar for the labels of the steps up.
    let scale = (W - left) / Math.max(...running)
    steps.forEach(([, v], i) => { if (v > 0) scale = Math.min(scale, (W - left - 1.8 - wide(money(v, true))) / running[i + 1]) })
    const X = v => left + v * scale
    const total = (name, v, y, fill, base) => {
      const label = money(v), inside = v * scale >= wide(label, SIZE.v) + 4
      need(inside || X(v) + 2 + wide(label, SIZE.v) <= W, where, `the amount of "${name}" does not fit; use a table`)
      return rect(left, y, v * scale, 7.4, fill) + t(0, y + base, name, { cls: 'b' }) + t(inside ? X(v) - 2 : X(v) + 2, y + base + .4, label, { cls: 'v', end: inside, fill: inside ? '#fff' : INK })
    }
    let y = big, at = start[1]
    let out = total(start[0], start[1], .6, INK, 5)
    for (const [name, v] of steps) {
      const to = at + v, a = Math.min(at, to), z = Math.max(at, to), label = money(v, true), x = v < 0 ? X(a) - 1.6 : X(z) + 1.6
      need(v >= 0 || x - wide(label) >= left - 2, where, `the label of "${name}" does not fit left of its bar; use a table`)
      out += `<path d="M${X(at).toFixed(2)} ${y - 1.5}V${y + 5.2}" stroke="${GREY}" stroke-width=".2"/>` + rect(X(a), y + .4, (z - a) * scale, 4.8, v < 0 ? GREY : INK) + t(0, y + 4.1, name) + t(x, y + 4.1, label, { cls: 'b', end: v < 0 })
      at = to
      y += row
    }
    y += 1
    out += `<path d="M${X(at).toFixed(2)} ${y - 2}V${y}" stroke="${GREY}" stroke-width=".2"/>` + total(end[0], end[1], y, RED, 5)
    // The difference between the two, when there is room for it.
    const diff = start[1] - end[1], said = `${money(Math.abs(diff))} ${diff > 0 ? L.lower : L.higher} (${Math.round(Math.abs(diff) / start[1] * 100)}%)`, room = wide(said) + 3
    const from = X(end[1]) + Math.max(0, end[1] * scale >= wide(money(end[1]), SIZE.v) + 4 ? 0 : wide(money(end[1]), SIZE.v) + 3)
    if (diff > 0 && X(start[1]) - from >= room + 4) {
      const mid = (from + X(start[1])) / 2
      out += `<path d="M${(from + .8).toFixed(2)} ${y + 3.7}H${X(start[1]).toFixed(2)}M${(X(start[1]) - .2).toFixed(2)} ${y + 1.7}V${y + 5.7}" stroke="${INK}" stroke-width=".25" fill="none"/>` + rect(mid - room / 2, y + 1, room, 5.4, '#fff') + t(mid, y + 4.9, said, { cls: 'b', mid: true })
    }
    return svg(y + 9, [start, ...steps, end].map(([n, v]) => `${n} ${money(v)}`).join(', '), out)
  },

  // { rows: [[name, certain, uncertain]], target, targetLabel, names?: [certain, uncertain], percentLabel? }
  progress: (c, L, where) => {
    const rows = array(c.rows, where, 'rows', 8).map(r => { need(Array.isArray(r) && r.length >= 2, where, 'every row is [name, certain, uncertain]'); return [String(r[0]), positive(r[1], where), positive(r[2] ?? 0, where)] })
    const target = num(c.target, where)
    need(target > 0, where, '"target" must be above zero')
    const fmt = n => number(n, L, c), names = c.names ?? [L.certain, L.uncertain], head = text(c.targetLabel, where, 'targetLabel'), pl = c.percentLabel ?? L.filled
    const left = column(rows.map(r => r[0]), where, 45), row = 8.6, edge = W - Math.max(14, wide('000%', SIZE.v) + 2)
    let scale = (edge - 9 - left) / Math.max(target, ...rows.map(r => r[1] + r[2]))
    for (const [, a, b] of rows) if (b) scale = Math.min(scale, (edge - left - 1.6 - wide(`+ ${fmt(b)}`)) / (a + b))
    const end = left + target * scale, hx = Math.min(end, W - wide(pl, 3.4) - 3), h = rows.length * row + 6
    const after = hx - wide(head, 3.4) < 0
    need(!after || end + 1 + wide(head, 3.4) <= W - wide(pl, 3.4) - 2, where, '"targetLabel" is too long for one line')
    const body = rows.map(([name, a, b], i) => {
      const y = i * row + 6, w = a * scale, p = b * scale
      need(!a || w >= wide(fmt(a)) + 2.4, where, `the bar of "${name}" is too small to hold its number; use a table`)
      return t(0, y + 4.7, name) + rect(left, y, end - left, 6.4, PANEL) + rect(left, y, w - .4, 6.4, INK) + rect(left + w, y, p, 6.4, PALE)
        + (a ? t(left + w - 1.8, y + 4.6, fmt(a), { cls: 'b', end: true, fill: '#fff' }) : '') + (b ? t(left + w + p + 1.6, y + 4.6, `+ ${fmt(b)}`, { cls: 'b' }) : '')
        + t(W, y + 5, `${percent(a, target)}%`, { cls: 'v', end: true })
    }).join('')
    return keys([[names[0], INK], [names[1], PALE]]) + svg(h, rows.map(([n, a, b]) => `${n}: ${names[0]} ${fmt(a)}, ${names[1]} ${fmt(b)}`).join(', '),
      t(after ? end + 1 : hx, 3, head, { end: !after }) + t(W, 3, pl, { end: true }) + body + `<path d="M${end.toFixed(2)} 4.4V${h}" stroke="${RED}" stroke-width=".5"/>`)
  },

  // { rows: [[name, value]], red?: index of the row it is about }
  zero: (c, L, where) => {
    const rows = array(c.rows, where, 'rows', 16).map(r => { need(Array.isArray(r) && r.length === 2, where, 'every row is [name, value]'); return [String(r[0]), num(r[1], where)] })
    const fmt = v => number(v, L, { ...c, sign: true })
    const left = column(rows.map(r => r[0]), where, 70), row = 6.3
    const low = Math.min(0, ...rows.map(r => r[1])), high = Math.max(0, ...rows.map(r => r[1]))
    need(high > low, where, 'all values are zero')
    const room = side => Math.max(0, ...rows.filter(r => side(r[1])).map(r => wide(fmt(r[1])) + 1.8))
    const x0 = left + room(v => v < 0), scale = (W - x0 - room(v => v >= 0)) / (high - low), zero = x0 - low * scale
    need(scale > 0, where, 'the labels leave no room for bars; use a table')
    const body = rows.map(([name, v], i) => {
      const y = i * row + 1, a = zero + Math.min(0, v) * scale, w = Math.abs(v) * scale
      return t(0, y + 4.1, name) + rect(a, y + .4, w, 4.8, i === c.red ? RED : v < 0 ? GREY : INK) + t(v < 0 ? a - 1.6 : a + w + 1.6, y + 4.1, fmt(v), { cls: 'b', end: v < 0 })
    }).join('')
    const h = rows.length * row + 2
    return svg(h, rows.map(([n, v]) => `${n} ${fmt(v)}`).join(', '), body + `<path d="M${zero.toFixed(2)} 0V${h}" stroke="${INK}" stroke-width=".3"/>`)
  },
}
export const chart = (c, L, where) => {
  if (!CHARTS[c?.type]) throw new Refusal(`${where}: unknown chart type "${c?.type}"; use one of ${Object.keys(CHARTS).join(', ')}, or "options" for options with scores`)
  return CHARTS[c.type](c, L, `${where} (${c.type} chart)`)
}
