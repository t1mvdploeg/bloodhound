export type Role = 'alpha' | 'pack' | 'retired' | 'none' // retired: a pack that handed over or was replaced; never an alpha
export type PackStatus = 'working' | 'waiting' | 'review' | 'rejected' | 'approved' | 'stuck' | 'paused' | 'planned' | 'pups' | 'handover'
export interface Limits { noNewAt: number; pause5hAt: number; pauseWeekAt: number; maxPack: number; maxPups: number; handoverAt: number; aliveMs: number; maxBlocks: number; maxTotalBlocks: number; packHandoverAt: number; silentMin: number; maxRejections: number }
export const LIMITS: Limits = { noNewAt: 85, pause5hAt: 95, pauseWeekAt: 98, maxPack: 3, maxPups: 4, handoverAt: 40, aliveMs: 180_000, maxBlocks: 3, maxTotalBlocks: 12, packHandoverAt: 40, silentMin: 30, maxRejections: 3 }
// Aliases, which Claude Code resolves to the latest version, so nothing goes stale.
export interface Models { build: string; review: string; search: string }
export const MODELS: Models = { build: 'sonnet', review: 'opus', search: 'haiku' }
export interface RunFile { id: string; goal: string; createdAt: string; mandate: string; decisions: string[]; criteria: string[]; limits?: Partial<Limits>; maxHeavy?: number; answers?: Record<string, string>; models?: Models; reportCommit?: string }
export interface AlphaFile { sessionName: string; heartbeat: string; contextPct: number | null; usage: { fiveHour: number | null; week: number | null; resetsAt: string | null; at?: string; fiveResetsAt?: string | null; weekResetsAt?: string | null }; cost?: { usd: number | null; before: number; session: string | null }; paused: null | { until: string | null; reason: string; by?: 'five' | 'week' }; notified?: { handover?: boolean; stuck?: string[]; noNew?: boolean; noUsage?: { since: string; told?: boolean } | null; waits?: Record<string, { key: string; since: string; told?: boolean }> } }
export interface PackFile { name: string; sessionId: string | null; branch: string | null; worktree: string | null; status: PackStatus; contextPct: number | null; lastStep: string; question: string | null; checks: { name: string; ok: boolean }[]; lastFromAlpha: string | null; alphaMessage?: string | null; alphaMessages?: { at: string; text: string }[]; seenAt?: string; blocksInRow: number; totalBlocks: number; usage?: { fiveHour: number | null; week: number | null; at: string }; progressSinceBlock: boolean; userStop: boolean; updatedAt: string
  kind: 'build' | 'research' | 'check'; cwd: string | null; dependsOn: string[]; fields: string[]; report: string | null; lastProgressAt: string
  baseline: { command: string; summary: string; at: string } | null; pinned: string | null; rejections: number
  oldSessions?: string[] // sessions that handed this pack over; the stop cleanup lists them
  signedCommit?: string | null // the commit the pack gave to `done`
  model?: string | null; verify?: string | null; evidence?: 'screens' | null
  ports?: number[]; registeredAt?: string // the dev-server ports of the brief; an approval stops what started on them since
  headAtStart?: string | null; pupsAtStart?: number
  cost?: { usd: number | null; pups: number; running: number; models: string[]; before?: number; session?: string | null }; notified?: { canStart?: boolean; howlAt?: string | null; blockedAt?: string | null; handover?: boolean } }
export interface Verdict { pack: string; approved: boolean; notes: string; commit: string | null; piece: string | null; at: string; round: number; rejections?: number; rejected?: { round: number; commit: string | null; piece: string | null; notes: string }[]; tests?: { commit: string; passed: boolean; summary: string } | null }
