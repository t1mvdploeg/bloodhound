// The questionnaire start_run insists on: skills can be read badly, a refused call cannot.
export const QUESTIONS = {
  purpose: 'What is it for, and who reads or uses the result?',
  result: 'What must come out, in what medium (image, HTML page, working screen, PDF, document), where is it read or used, is there an earlier example it should be like, and when is it good enough?',
  outOfScope: 'What is out of scope, confidential or off limits?',
  weight: 'How heavy may it be: packs x pups, and which models?',
  reviewPups: 'May review pups run: one final review of everything at the end (recommended), also two per pack for risky work, or none?',
  autostart: 'May a dependent pack start by itself once its dependency is approved, and is the user away?',
  taste: 'Does anything get a new look, and must the user see one screen of it before a pack builds the rest? (Nothing visible in this hunt: "Not asked, nothing visible".)',
  workplace: 'Where do the packs work, and what is the git state (worktrees, uncommitted work, no git)?',
} as const

export type Answers = Record<keyof typeof QUESTIONS, string>

// The answers as given, or the refusal that names every missing one with its question.
export function intake(raw: unknown): { answers: Answers } | { deny: string } {
  const a = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
  const keys = Object.keys(QUESTIONS) as (keyof Answers)[]
  const missing = keys.filter((k) => typeof a[k] !== 'string' || !(a[k] as string).trim())
  if (!missing.length) return { answers: Object.fromEntries(keys.map((k) => [k, (a[k] as string).trim()])) as Answers }
  return { deny: `bloodhound: start_run needs answers to the questionnaire. Missing:
${missing.map((k) => `- answers.${k}: ${QUESTIONS[k]}`).join('\n')}
Ask the user (AskUserQuestion, or numbered plain text over Remote Control). Never fill in an answer the user did not give; if the user said it earlier, write "Not asked, the user said earlier: ...".` }
}
