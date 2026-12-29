// Every fixed word of a report, per language. The input's "labels" overrides any of them, so another language needs no code.
export const LABELS = {
  en: {
    kicker: 'Research and advice', for: 'For', by: 'By', status: 'Status',
    contents: 'Contents', method: 'How this was researched', summary: 'Summary', conclusion: 'My conclusion', advice: 'My advice',
    sources: 'Sources', table: 'Table', figure: 'Figure', total: 'Total',
    good: 'Strong', mid: 'Could be better', bad: 'Fix first',
    part: 'Part', judgement: 'Judgement', sentence: 'In one sentence', strong: 'What is strong', worry: 'What worries me', first: 'What I would do first',
    howNumbers: 'The small numbers in the text refer to the sources in chapter {n}. Two or more numbers mean that the fact rests on more than one source. One number means there is one source and I could not confirm it elsewhere. Where I calculate or estimate, the text says so.',
    howApa: 'The brackets show where a fact comes from: who made the source and in which year. The full details are in chapter {n}. Two or more sources mean that the fact rests on all of them; one means I could not confirm it elsewhere. Conversations appear only in the text, with name and date. Where I calculate or estimate, the text says so.',
    releaseCheck: 'Release check', passed: 'Passed', fixFirst: 'Fix first', notCheckedWord: 'Not checked', result: 'Result',
    holds: 'What holds the release', nothingHolds: 'Nothing holds the release.', smaller: 'Smaller problems', notChecked: 'What was not checked',
    ready: 'Ready', notReady: 'Not ready', notFullyChecked: 'Not fully checked',
    problem: 'Problem', weight: 'Weight', place: 'Place', critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low',
    colSource: 'Title and publisher', colRead: 'Read on', colLink: 'Link', source: 'Source', sourcesShort: 'Sources',
    certain: 'Certain', uncertain: 'Not certain', filled: 'Certain', lower: 'lower', higher: 'higher',
    // APA. The English manual gives the date read only when the content is made to change (`live`).
    nd: 'n.d.', talk: 'personal communication', and: 'and', retrieved: 'Retrieved {date}, from {link}', alwaysRetrieved: false,
    note: 'Note', from: 'Data from', internal: 'Internal document', articles: '^(the|an|a) ',
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    shortMonths: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    dayFirst: false,
  },
  nl: {
    kicker: 'Onderzoek en advies', for: 'Voor', by: 'Door', status: 'Status',
    contents: 'Inhoud', method: 'Hoe dit is onderzocht', summary: 'Samenvatting', conclusion: 'Mijn conclusie', advice: 'Mijn advies',
    sources: 'Bronnen', table: 'Tabel', figure: 'Figuur', total: 'Totaal',
    good: 'Sterk', mid: 'Kan beter', bad: 'Eerst oplossen',
    part: 'Onderdeel', judgement: 'Oordeel', sentence: 'In één zin', strong: 'Wat ik sterk vind', worry: 'Wat me zorgen geeft', first: 'Wat ik als eerste zou doen',
    howNumbers: 'De kleine cijfers in de tekst verwijzen naar de bronnen in hoofdstuk {n}. Bij twee of meer nummers steunt een feit op meer dan één stuk. Bij één nummer is er één bron en heb ik het niet elders kunnen bevestigen. Waar ik reken of schat, staat dat er in woorden bij.',
    howApa: 'Tussen haakjes staat waar een feit vandaan komt: de maker van het stuk en het jaar. De volledige gegevens staan in hoofdstuk {n}. Staan er twee of meer stukken, dan steunt het feit op allemaal; staat er één, dan heb ik het niet elders kunnen bevestigen. Gesprekken staan alleen in de tekst, met naam en datum. Waar ik reken of schat, staat dat er in woorden bij.',
    releaseCheck: 'Releasecontrole', passed: 'Geslaagd', fixFirst: 'Eerst oplossen', notCheckedWord: 'Niet getest', result: 'Uitkomst',
    holds: 'Wat de release tegenhoudt', nothingHolds: 'Niets houdt de release tegen.', smaller: 'Kleinere problemen', notChecked: 'Wat niet is gecontroleerd',
    ready: 'Klaar', notReady: 'Niet klaar', notFullyChecked: 'Niet volledig gecontroleerd',
    problem: 'Probleem', weight: 'Ernst', place: 'Plek', critical: 'Kritiek', high: 'Hoog', medium: 'Middel', low: 'Laag',
    colSource: 'Titel en uitgever', colRead: 'Gelezen op', colLink: 'Link', source: 'Bron', sourcesShort: 'Bronnen',
    certain: 'Zeker', uncertain: 'Niet zeker', filled: 'Zeker', lower: 'lager', higher: 'hoger',
    // The Dutch guide (SURF) always gives the date read.
    nd: 'z.d.', talk: 'persoonlijke communicatie', and: 'en', retrieved: 'Geraadpleegd op {date}, van {link}', alwaysRetrieved: true,
    note: 'Opmerking', from: 'Gegevens afkomstig van', internal: 'Intern document', articles: '^(de|het|een) ',
    months: ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'],
    shortMonths: ['jan.', 'feb.', 'mrt.', 'apr.', 'mei', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'],
    dayFirst: true,
  },
}
// The writer's own labels go into the page as they are, so markup is refused.
export const labelsFor = (lang, own) => {
  need(!/[<>]/.test(JSON.stringify(own ?? {})), 'labels', 'a label is plain text, without < or >')
  need(/^[\w-]{2,12}$/.test(lang), 'report', '"lang" is a language code such as en or nl')
  return { ...(LABELS[lang] ?? LABELS.en), ...own, lang }
}

import { need } from './util.mjs'

export const ISO = /^\d{4}-\d{2}-\d{2}$/
// 2026-13-40 has the shape of a date and is none.
export const realDate = iso => { const d = new Date(`${iso}T00:00:00Z`); return ISO.test(iso) && !isNaN(d) && d.toISOString().startsWith(iso) }
const parts = iso => iso.split('-').map(Number)
export const dayMonth = (iso, L, months = L.months) => { const [, m, d] = parts(iso); return L.dayFirst ? `${d} ${months[m - 1]}` : `${months[m - 1]} ${d}` }
export const longDate = (iso, L, months = L.months) => `${dayMonth(iso, L, months)}${L.dayFirst ? '' : ','} ${parts(iso)[0]}`

// Amounts the tool draws: 1.400.000,5 in Dutch and German style, 1,400,000.5 otherwise.
const base = L => L.lang.split('-')[0]
const comma = L => !['en', 'ja', 'zh'].includes(base(L))
export const number = (n, L, { sign = false, prefix = '', suffix = '' } = {}) => {
  const [whole, dec] = String(Math.round(Math.abs(n) * 100) / 100).split('.')
  const digits = whole.replace(/\B(?=(\d{3})+$)/g, comma(L) ? '.' : ',') + (dec ? (comma(L) ? ',' : '.') + dec : '')
  const pre = prefix && (base(L) === 'en' && /^[€$£]$/.test(prefix) ? prefix : prefix + '\u00a0')
  return `${n < 0 ? '−' : sign && n > 0 ? '+' : ''}${pre}${digits}${suffix}`
}
// The other way round, for checking sums in cells the writer wrote as text. Not a number: null.
export const parseNumber = (v, L) => {
  if (typeof v === 'number') return v
  let s = String(v ?? '').replace(/\*\*|\{[\d, ]+\}|[€$£%\s\u00a0+]/g, '').replace(/−/g, '-').replace(/\.$|,[-–—]$/, '')
  s = comma(L) ? s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.') : s.replace(/,(?=\d{3}(\D|$))/g, '')
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null
}
