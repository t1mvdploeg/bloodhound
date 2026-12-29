import { test, expect } from 'claude-code/testing'
import { intake, QUESTIONS } from '../hooks/lib/intake'

const full = Object.fromEntries(Object.keys(QUESTIONS).map((k) => [k, ` ${k} `]))

test('intake: complete answers are kept, trimmed, and unknown keys dropped', () => {
  expect(intake({ ...full, extra: 'x' })).toEqual({ answers: Object.fromEntries(Object.keys(QUESTIONS).map((k) => [k, k])) })
})

test('intake: every missing, empty or non-string answer is named with its question', () => {
  for (const raw of [undefined, null, 'yes', ['a']]) for (const [k, q] of Object.entries(QUESTIONS)) expect((intake(raw) as { deny: string }).deny).toContain(`- answers.${k}: ${q}`)
  const r = intake({ ...full, purpose: '  ', result: 5, weight: undefined }) as { deny: string }
  expect(r.deny.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.split(':')[0])).toEqual(['- answers.purpose', '- answers.result', '- answers.weight'])
  expect(r.deny).toContain('Never fill in an answer the user did not give')
})

test('intake: the result question asks for the medium and where it is used', () => {
  for (const word of ['image', 'HTML page', 'working screen', 'PDF', 'document', 'read or used', 'earlier example']) expect(QUESTIONS.result).toContain(word)
})
