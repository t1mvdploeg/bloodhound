// The proof card of a hunt: what the mod stored, written by code, so no model can make it look better than it was.
import { costTotal } from './rules'
import type { AlphaFile, PackFile, RunFile, Verdict } from './types'

// One line, and nothing that breaks a table or opens a tag.
const cell = (v: unknown, max = 200) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim()
  return (t.length > max ? `${t.slice(0, max - 1)}…` : t).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;')
}
const usd = (n: number | null) => (n === null ? 'unknown' : `$${n.toFixed(2)}`)

function tests(p: PackFile, v: Verdict | null): string {
  if (p.kind !== 'build') return `no code (${p.kind})`
  if (!p.verify) return 'not tested: no test command'
  const t = v?.approved ? v.tests : null
  if (!t) return `not tested: ${cell(p.verify)}`
  return t.by === 'mod' ? `${cell(p.verify)}, exit ${t.exitCode ?? '?'}, ${t.seconds ?? '?'} s, run by the plugin` : `${cell(p.verify)}, ${t.passed ? 'passed' : 'failed'} according to the alpha`
}

export function proofCard(run: RunFile, packs: PackFile[], verdicts: Record<string, Verdict | null>, alpha: AlphaFile | null, endedAt: string): string {
  const of = (p: PackFile) => verdicts[p.name] ?? null
  // The verdict decides, not the pack's own file, which its session can write.
  const approved = (p: PackFile) => { const v = of(p); return !!v?.approved && !v.piece && (p.kind !== 'build' || (!!v.commit && v.commit.toLowerCase() === p.pinned?.toLowerCase())) }
  const status = (p: PackFile) => (approved(p) ? 'approved' : p.status === 'approved' ? 'approved in its own file, no matching verdict' : cell(p.status))
  const rejected = packs.flatMap((p) => (of(p)?.rejected ?? []).map((r) => `- ${cell(p.name)}, round ${r.round}${r.piece ? ` (${cell(r.piece)})` : ''}: ${cell(r.notes, 600) || 'no reason given'}`))
  const loose = packs.flatMap((p) => { const l = of(p)?.loosened; return l ? [`- ${cell(p.name)}: ${l.found.map((f) => cell(f)).join('; ')}. Answer: ${cell(l.answer, 600)}`] : [] })
  const unseen = packs.filter((p) => of(p)?.approved && of(p)?.compared === false).map((p) => cell(p.name))
  const own = packs.filter((p) => of(p)?.compared === 'pack file').map((p) => cell(p.name))
  const costs = [...packs.map((p) => costTotal(p.cost)), costTotal(alpha?.cost)]
  const known = costs.filter((c): c is number => c !== null)
  return `${[
    `# Proof card: ${cell(run.goal) || run.id}`, '',
    'Written by the plugin from what it stored. It can hold private names and paths: read it before you share it.', '',
    `- Hunt: ${run.id}`, `- From ${run.createdAt} to ${endedAt}`,
    `- Approved: ${packs.filter(approved).length} of ${packs.length} packs`,
    `- Cost: ${known.length ? `${usd(known.reduce((a, b) => a + b, 0))}${known.length < costs.length ? ', not every session is known' : ''}` : 'unknown'}, of which the alpha ${usd(costTotal(alpha?.cost))} (approximate)`, '',
    '| Pack | Status | Commit | Tests on that commit | Rejected | On the base branch | Cost |', '| --- | --- | --- | --- | --- | --- | --- |',
    ...packs.map((p) => `| ${[cell(p.name), status(p), (p.kind === 'build' && (of(p)?.commit ?? p.pinned)?.slice(0, 12)) || '-', tests(p, of(p)), `${of(p)?.rejected?.length ?? p.rejections}x`,
      p.kind === 'build' ? cell(run.landed?.[p.name] ?? 'not checked') : '-', usd(costTotal(p.cost))].join(' | ')} |`),
    ...(rejected.length ? ['', '## Rejections', '', ...rejected] : []),
    ...(unseen.length ? ['', `Not compared with the start commit, so a removed or skipped test would not show: ${unseen.join(', ')}.`] : []),
    ...(own.length ? ['', `Compared with a start commit that only the pack's own file names (a handover), so not verified: ${own.join(', ')}.`] : []),
    ...(loose.length ? ['', '## Tests that were removed, skipped or changed', '', ...loose] : []),
    '', '## What this does not say', '', 'Green tests say nothing about what the tests cover. A check marked "according to the alpha" is a model\'s word, not a measurement.',
  ].join('\n')}\n`
}
