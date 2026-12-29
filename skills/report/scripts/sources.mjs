// Sources: what each style needs, the APA 7 text (Dutch after the SURF guide) and the numbered list. Pure: data in, HTML out.
import { longDate, dayMonth, realDate } from './lang.mjs'
import { esc, need, Refusal } from './util.mjs'

export const KINDS = ['report', 'web', 'internal', 'interview', 'article', 'book', 'news', 'law']
const has = (s, k) => s[k] !== undefined && s[k] !== ''
// A link breaks after a slash only, never at the hyphen in its last word.
const breakable = url => url.replace(/^(https?:\/\/[^/]*\/?)(.*)$/, (_, host, path) => [host, ...path.split(/(?<=\/)/)].map(x => x.length > 45 ? esc(x) : `<span class="nw">${esc(x)}</span>`).join('<wbr>'))
const href = link => /^https?:\/\//i.test(link) ? link : 'https://' + link
const doiUrl = doi => 'https://doi.org/' + doi.replace(/^((https?:\/\/)?(www\.|dx\.)?doi\.org\/|doi:)\s*/i, '')
const people = s => Array.isArray(s.author)
const yearOf = s => s.date ? +String(s.date).slice(0, 4) : s.year ?? null
const TALK = s => s.kind === 'interview'

// What is missing, in words. A key that is absent was never looked up; `null` means: looked up, the source has none.
export const missing = (s, style) => {
  const out = []
  const want = (...keys) => keys.forEach(k => { if (!has(s, k)) out.push(k) })
  const filled = (...keys) => keys.forEach(k => { if (!has(s, k) || s[k] === null) out.push(k) })
  const onPaper = ['article', 'book'].includes(s.kind)
  if (style === 'apa') {
    if (!KINDS.includes(s.kind)) return [`kind (one of ${KINDS.join(', ')})`]
    if (TALK(s)) {
      filled('read')
      if (!(people(s) && s.author.length === 1 && s.author[0].initials)) out.push('author: the name of the person spoken to, as [{ "last", "initials" }]')
      return out
    }
    filled('title')
    if (s.kind !== 'law') want('author')
    if (['news', 'law'].includes(s.kind)) want('date')
    else if (!has(s, 'date')) want('year')
    if (s.kind === 'article') filled('journal')
    if (s.kind === 'book') filled('publisher')
  } else {
    filled('title')
    if (s.kind !== 'law' && !s.publisher && !s.journal && !s.author && !(s.author === null && s.publisher === null)) out.push('publisher')
  }
  // A DOI replaces the link and the date read.
  if (onPaper) want('doi')
  if (!(onPaper && s.doi)) {
    want('link')
    if (s.link || !has(s, 'link')) filled('read')
  }
  return [...new Set(out)]
}

// A link and a DOI are printed and can be clicked: only the web, never a place on the writer's machine.
const UNFIT = /[\s\p{Cc}\p{Cf}<>]/u
const checkLinks = ({ link, doi }, where) => {
  if (link) {
    need(typeof link === 'string' && !/^([a-z]:|file:|[\/~.])|\\/i.test(link), where, '"link" is a path on a machine, which the reader cannot open; use "link": null and describe the document in "title"')
    need(!UNFIT.test(link), where, '"link" holds a space, a line break, a control character, < or >; copy it again, or write %20, %3C and %3E')
    need(/^https?:\/\//i.test(link) || /^[^\/?#:]+\.[^\/?#:]+(:\d+)?([\/?#]|$)/.test(link), where, '"link" is a web address (http or https); for anything else use "link": null and describe the document in "title"')
  }
  if (doi) {
    const id = typeof doi === 'string' ? doiUrl(doi).slice('https://doi.org/'.length) : ''
    need(id.startsWith('10.') && !UNFIT.test(id), where, '"doi" starts with 10. and holds no space, line break, < or > (write %3C and %3E)')
  }
}

export const checkSources = (list, style) => {
  const lacks = list.flatMap((s, i) => {
    need(s && typeof s === 'object', `source ${i + 1}`, 'must be an object')
    need(!s.author || typeof s.author === 'string' || (people(s) && s.author.every(a => a?.last)), `source ${i + 1}`, 'author is a name (an organisation) or a list of { "last", "initials" }')
    need(s.year === undefined || s.year === null || Number.isInteger(s.year), `source ${i + 1}`, 'year is a number, such as 2025, or null')
    for (const k of ['read', 'date']) need(!s[k] || realDate(s[k]), `source ${i + 1}`, `${k} is a date that exists, as YYYY-MM-DD`)
    checkLinks(s, `source ${i + 1} (${s.title ?? 'no title'})`)
    const x = missing(s, style)
    return x.length ? [`source ${i + 1} (${s.title ?? 'no title'}): missing ${x.join(', ')}`] : []
  })
  if (lacks.length) throw new Refusal(`incomplete sources for style "${style}" (null means: looked for, the source has none)\n  ${lacks.join('\n  ')}`)
}

export const apa = (sources, L) => {
  const sort = (a, b) => String(a).localeCompare(String(b), L.lang, { ignorePunctuation: true, sensitivity: 'base' })
  const articles = new RegExp(L.articles, 'i')
  const title = s => esc(String(s.title).replace(/\.$/, ''))
  // In the text: one or two names, or the first with et al. Without an author the title takes that place.
  const name = (s, and = '&amp;') => !s.author ? (s.kind === 'law' ? title(s) : s.kind === 'news' || s.kind === 'article' ? `“${title(s)}”` : `<i>${title(s)}</i>`) : !people(s) ? esc(s.author) : s.author.length > 2 ? `${esc(s.author[0].last)} et al.` : s.author.map(a => esc(a.last)).join(` ${and} `)
  const full = s => {
    if (!s.author) return ''
    if (!people(s)) return esc(s.author)
    const a = s.author.map(x => x.initials ? `${esc(x.last)}, ${esc(x.initials)}` : esc(x.last))
    if (a.length > 20) return `${a.slice(0, 19).join(', ')}, . . . ${a.at(-1)}`
    return a.length > 1 ? `${a.slice(0, -1).join(', ')}, &amp; ${a.at(-1)}` : a[0]
  }
  const lead = s => (full(s) || title(s)).replace(/&amp;/g, '')
  const plain = s => String(s.title).replace(articles, '')
  const list = sources.map((s, i) => ({ ...s, n: i + 1 })).filter(s => !TALK(s))
    .sort((a, b) => sort(lead(a), lead(b)) || (yearOf(a) ?? 0) - (yearOf(b) ?? 0) || String(a.date ?? '').localeCompare(String(b.date ?? '')) || sort(plain(a), plain(b)))
  const label = {}
  for (const s of list) {
    const same = list.filter(o => lead(o) === lead(s) && yearOf(o) === yearOf(s)), at = same.indexOf(s), year = yearOf(s)
    label[s.n] = (year ?? L.nd) + (same.length > 1 ? (year ? '' : '-') + String.fromCharCode(97 + at) : '')
  }
  // Two different sets of authors that shorten to the same words would be read as one source.
  for (const a of list) for (const b of list) if (a.n < b.n && lead(a) !== lead(b) && name(a) === name(b) && label[a.n] === label[b.n]) throw new Refusal(`sources ${a.n} and ${b.n} look the same in the text (${name(a).replace(/<[^>]+>/g, '')}, ${label[a.n]}); this tool cannot tell them apart, use "sources": "numbers"`)
  const link = n => `<a href="#src-${n}">${label[n]}</a>`
  // One group per author, the groups in alphabetical order, the years of one author together.
  const groups = (ids, and) => {
    const by = new Map()
    for (const n of ids) {
      const s = { ...sources[n - 1], n }, key = TALK(s) ? 'talk' + n : lead(s)
      if (!by.has(key)) by.set(key, TALK(s) ? { sort: s.author[0].last, name: `${esc(s.author[0].initials)} ${esc(s.author[0].last)}`, years: [`${L.talk}, ${longDate(s.read, L)}`] } : { sort: lead(s), name: name(s, and), ns: [] })
      by.get(key).ns?.push(n)
    }
    return [...by.values()].map(g => ({ ...g, years: g.years ?? list.filter(s => g.ns.includes(s.n)).map(s => link(s.n)) })).sort((a, b) => sort(a.sort, b.sort))
  }
  const entry = s => {
    const full_ = full(s), when = `(${label[s.n]}${['news', 'web', 'law'].includes(s.kind) && s.date ? `, ${dayMonth(s.date, L)}` : ''}).`
    const t = title(s), end = /[?!]$/.test(t) ? '' : '.'
    const edition = s.edition ? ` (${esc(s.edition)})` : ''
    const what = s.kind === 'article' || s.kind === 'news' ? `${t}${end}` : `<i>${t}</i>${edition}${s.kind === 'internal' ? ` [${L.internal}]` : ''}${end}`
    let where = ''
    if (s.kind === 'article') where = ` <i>${esc(s.journal)}${s.volume ? `, ${esc(s.volume)}` : ''}</i>${s.issue ? `(${esc(s.issue)})` : ''}${s.pages ? `, ${esc(s.pages)}` : ''}.`
    else if (s.publisher && s.publisher !== s.author) where = s.kind === 'news' ? ` <i>${esc(s.publisher)}</i>.` : ` ${esc(s.publisher)}.`
    const url = u => `<a class="red" href="${esc(u)}">${breakable(u)}</a>`
    const found = s.doi ? url(doiUrl(s.doi)) : !s.link ? '' : L.alwaysRetrieved || s.live ? L.retrieved.replace('{date}', () => longDate(s.read, L)).replace('{link}', () => url(href(s.link))) : url(href(s.link))
    const head = full_ ? `${full_.replace(/\.$/, '')}. ${when} ${what}` : `${what} ${when}`
    return `${head}${where}${found ? ' ' + found : ''}`
  }
  return {
    cite: ids => `(${groups(ids).map(g => `${g.name}, ${g.years.join(', ')}`).join('; ')})`,
    // Running text, for the note under a table or chart.
    says: ids => { const g = groups(ids, L.and).map(g => `${g.name}\u00a0(${g.years.join(', ')})`); return g.length > 1 ? `${g.slice(0, -1).join(', ')} ${L.and} ${g.at(-1)}` : g[0] },
    entries: list.map(s => ({ n: s.n, html: entry(s) })),
  }
}

// The numbered list: title and publisher, date read, link.
export const numbered = (sources, L) => {
  const rows = sources.map((s, i) => {
    const who = s.publisher ?? s.journal ?? (people(s) ? s.author.map(a => a.last).join(', ') : s.author) ?? ''
    const link = s.doi ? doiUrl(s.doi) : s.link ? href(s.link) : ''
    return `<tr id="src-${i + 1}"><td>${i + 1}</td><td>${esc(s.title ?? s.author?.[0]?.last ?? '')}${who ? `, <span class="${String(who).length < 45 ? 'nw' : ''}">${esc(who)}</span>` : ''}</td><td class="nw">${s.read ? longDate(s.read, L, L.shortMonths) : '–'}</td><td>${link ? `<a class="red" href="${esc(link)}">${esc(link.replace(/^https:\/\//, ''))}</a>` : '–'}</td></tr>`
  }).join('')
  return `<table class="t bron"><colgroup><col style="width:5%"><col style="width:49%"><col style="width:13%"><col style="width:33%"></colgroup><thead><tr><th></th><th>${esc(L.colSource)}</th><th>${esc(L.colRead)}</th><th>${esc(L.colLink)}</th></tr></thead><tbody>${rows}</tbody></table>`
}
