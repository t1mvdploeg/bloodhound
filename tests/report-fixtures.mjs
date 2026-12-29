// Invented inputs for the report tests. No real company, person or source; links go to example.com.
const src = (title, more) => ({ title, author: 'Harbour Institute', year: 2025, kind: 'report', read: '2026-11-09', link: `example.com/${title.toLowerCase().replace(/\W+/g, '-')}`, ...more })

// Three chapters, no tables, no sources.
export const short = () => ({
  kind: 'advice', lang: 'en', title: 'Moving the print shop', subtitle: 'Advice on the lease, the timing and the risks', by: 'A. Writer', for: 'Quill Press Ltd', date: '2026-12-14', status: 'Draft',
  method: ['I visited the unit twice and read the draft lease.'],
  summary: {
    subject: 'Quill Press prints for local societies and has to leave its building next summer. This report says whether to take the unit on the canal.',
    conclusion: 'Take the canal unit. It is dearer per month, but the presses fit without building work and the move takes one weekend.',
    strong: ['The floor carries the large press as it is.', 'Both printers live nearer to the canal unit.'], worry: ['The rent rises after the third year.'], first: 'Ask the landlord for a written rent cap before signing.',
  },
  chapters: ['The building', 'The move', 'What can go wrong'].map(title => ({ title, blocks: [
    { p: 'The canal unit has one large room, a loading door at street height and a small office. The floor was poured for a joinery and is level. Nothing needs to be broken out before the presses go in, which is the main difference with the other unit that was on offer.' },
    { h: 'What was looked at' },
    { p: 'Two visits and the draft lease. The questions were these:' },
    { list: ['Does the large press fit through the door?', 'Who pays for the roof?', 'When can the lease be ended?'] },
    { advice: 'sign for three years with a right to extend, not for ten.' },
  ] })),
})

// Dutch, APA, sixty sources of every kind, a long table and every chart.
export const long = () => {
  const kinds = [
    i => src(`Rapport nummer ${i}`, {}),
    i => src(`Artikel over kades ${i}`, { kind: 'article', author: [{ last: `Visser${i}`, initials: 'J.' }, { last: 'De Boer', initials: 'M. K.' }], journal: 'Tijdschrift voor Waterbouw', volume: 12, issue: 3, pages: '45-61', doi: `10.1234/kade.${i}`, read: undefined, link: undefined }),
    i => src(`Handboek kademuren ${i}`, { kind: 'book', author: [{ last: `Mulder${i}`, initials: 'P.' }], publisher: 'Uitgeverij Peil', edition: '2e druk', doi: null, link: null }),
    i => src(`Kade ${i} blijft dicht`, { kind: 'news', author: null, date: '2026-03-14', publisher: 'De Havenkrant' }),
    i => src(`Onderhoud van kade ${i}`, { kind: 'web', author: `Gemeente Voorbeeld ${i}`, date: '2025-06-02' }),
    i => src(`Waterverordening ${i}`, { kind: 'law', author: undefined, date: '2024-01-01', publisher: 'Overheid.nl' }),
  ]
  const sourceList = Array.from({ length: 60 }, (_, i) => kinds[i % kinds.length](i + 1))
  const p = i => ({ p: `De kade bij vak ${i} is op ${i + 3} plekken nagemeten en de muur staat daar nog recht, maar het voegwerk laat los en achter de muur is grond weggespoeld.{${(i % 60) + 1}} Dat is geen acuut gevaar. Het wordt dat wel als er nog een winter met hoog water overheen gaat, en dan is herstel veel duurder dan nu.{${((i + 30) % 60) + 1}}` })
  return {
    kind: 'advice', lang: 'nl', sources: 'apa', title: ['Herstel van de kade', 'in Voorbeeldhaven'], subtitle: 'Advies over de staat, de kosten en de volgorde van het werk', by: 'B. Schrijver', for: 'Vereniging van Eigenaren Voorbeeldhaven', date: '2026-12-14', status: 'Vertrouwelijk',
    summary: {
      subject: 'De kade van Voorbeeldhaven is zestig jaar oud. Dit rapport zegt wat er eerst moet gebeuren.',
      conclusion: 'Herstel eerst vak drie. De rest kan twee jaar wachten, mits u elk voorjaar laat meten.',
      figures: [{ value: '€ 480.000', caption: 'raming voor alle vakken', hit: true }, { value: 12, caption: 'vakken onderzocht' }],
      parts: [{ name: 'Muur', judge: 'mid', text: 'Staat recht, voegen laten los.', chapter: 'muur' }, { name: 'Grond', judge: 'bad', text: 'Achter vak drie is grond weg.' }, { name: 'Palen', judge: 'good', text: 'Geen aantasting gevonden.' }],
      strong: ['De palen zijn gezond.'], worry: ['Vak drie zakt.'], first: 'Laat vak drie deze winter afzetten.',
    },
    method: ['Ik heb de kade twee keer bezocht en de stukken gelezen.', { sources: true }],
    chapters: [
      { id: 'muur', title: 'De muur', blocks: [...Array.from({ length: 8 }, (_, i) => p(i)),
        { chart: { type: 'parts', title: 'Kosten per jaar en soort werk', note: 'In duizenden euro’s.', from: '1,2', series: ['Voegen', 'Grond', 'Hekwerk'], red: 1, rows: [['2027', [60, 110, 40]], ['2028', [70, 40, 50]], ['2029', [80, 45, 30]]], callout: 'Grond: vooral in het eerste jaar' } }] },
      { title: 'De kosten', blocks: [p(9), p(10),
        { table: { title: 'Alle posten per vak', note: 'In euro’s, exclusief btw.', from: '3', head: ['Post', 'Vak', 'Bedrag'], rows: [...Array.from({ length: 58 }, (_, i) => [`Voegen en metselwerk, onderdeel ${i + 1}`, String((i % 12) + 1), 1000 + i * 10]), { cells: ['Totaal', '', 58 * 1000 + 10 * (57 * 58 / 2)], kind: 'sum', of: Array.from({ length: 58 }, (_, i) => i + 1) }] } },
        p(11),
        { chart: { type: 'waterfall', title: 'Van de oude raming naar de nieuwe', prefix: '€', start: ['Raming 2024', 400000], steps: [['Prijsstijging', 60000], ['Extra grondwerk', 90000], ['Hekwerk hergebruikt', -45000], ['Minder voegwerk', -25000]], end: ['Raming nu', 480000] } },
        p(12), { chart: { type: 'progress', title: 'Geld voor het herstel', note: 'In euro’s.', target: 480000, targetLabel: 'Nodig: € 480.000', names: ['Gereserveerd', 'Toegezegd'], rows: [['Vereniging', 210000, 40000], ['Gemeente', 60000, 90000], ['Fonds', 0, 75000]] } },
        p(13), { chart: { type: 'zero', title: 'Verschil met de begroting per vak', note: 'In euro’s.', prefix: '€', red: 2, rows: [['Vak 1', 4000], ['Vak 2', -2500], ['Vak 3', 38000], ['Vak 4', -12000], ['Vak 5', 0]] } },
      ] },
      { title: 'Keuzes', blocks: [p(14), { chart: { type: 'options', title: 'Drie manieren van herstel', note: 'Score van 1 tot 5.', names: ['Alles nu', 'Vak drie eerst', 'Afwachten'], pick: 1, rows: [['Veiligheid', [5, 4, 1]], ['Kosten nu', [1, 4, 5]], ['Overlast', [2, 4, 5]]] } },
        { advice: 'begin met vak drie en meet de rest elk voorjaar.{5}' }, ...Array.from({ length: 30 }, (_, i) => p(i + 30))] },
    ],
    sourceList,
  }
}

export const release = (n = 0, more = {}) => ({
  kind: 'release', lang: 'en', project: 'Lantern Supply', date: '2026-12-12', commit: '7c41e9a', branch: 'release-2.4',
  intro: 'Can version 2.4 of the web shop go live? Eight parts were checked.',
  verdict: n ? { state: 'Not ready', text: `My advice is to wait. ${n} problems are confirmed.` } : { state: 'Ready', text: 'Nothing that was checked holds the release.' },
  figures: [{ value: n, caption: 'confirmed problems' }, { value: n ? '7 of 8' : '8 of 8', caption: 'parts checked' }],
  parts: [{ name: 'Buying a lantern', status: n ? 'red' : 'green', result: n ? 'Problems found.' : 'Works.' }, { name: 'Test suite', status: 'green', result: 'All tests pass.' }, { name: 'Order emails', status: n ? 'not checked' : 'green', result: n ? 'The test shop has no mailbox.' : 'All arrived.' }],
  findings: Array.from({ length: n }, (_, i) => ({ title: `Problem number ${i + 1} in the checkout, found by trying it`, severity: ['critical', 'high', 'medium', 'medium', 'low'][i % 5], where: `src/checkout/step-${i + 1}.ts:${10 + i}` })),
  first: n ? 'Repair the first problem, then run this check again.' : 'Ship it, and watch the first orders.',
  notChecked: [{ what: 'Real payments', why: 'All orders were paid with a test card.' }],
  ...more,
})
