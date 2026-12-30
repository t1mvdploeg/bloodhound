import { test, expect } from 'claude-code/testing'
import { howls, silent, startable } from '../hooks/lib/heartbeat'
import { newPack } from '../hooks/lib/runs'
import { LIMITS } from '../hooks/lib/types'

const NOW = Date.parse('2026-11-28T12:00:00Z')
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString()
const pack = (o: any = {}) => ({ ...newPack('a'), status: 'working' as const, lastProgressAt: ago(31), ...o })

test('howl once per silence', () => {
  expect(howls([pack()], NOW, LIMITS)).toEqual([{ name: 'a', text: '[bloodhound] howl: a silent for 31 min' }])
  expect(howls([pack({ lastProgressAt: ago(29) })], NOW, LIMITS)).toEqual([])
  expect(howls([pack({ notified: { howlAt: ago(1) } })], NOW, LIMITS)).toEqual([])
  expect(howls([pack({ lastProgressAt: ago(45) })], NOW, { ...LIMITS, silentMin: 60 })).toEqual([])
})

test('howl restarts after progress', () => {
  // howlAt (40 min ago) is older than the new progress (31 min ago): silent again, howl again.
  expect(howls([pack({ notified: { howlAt: ago(40) } })], NOW, LIMITS).length).toBe(1)
})

test('no howl for planned, approved, review or paused packs', () => {
  for (const status of ['planned', 'approved', 'review', 'paused', 'waiting', 'handover'])
    expect(howls([pack({ status })], NOW, LIMITS)).toEqual([])
  for (const status of ['working', 'rejected', 'stuck', 'pups'])
    expect(howls([pack({ status })], NOW, LIMITS).length).toBe(1)
})

test('startable waits for every dependency', () => {
  const b = pack({ name: 'b', status: 'planned', dependsOn: ['a', 'c'] })
  const a = (status: string) => pack({ name: 'a', status })
  const c = (status: string) => pack({ name: 'c', status })
  expect(startable([b, a('approved'), c('review')])).toEqual([])
  expect(startable([b, a('approved'), c('approved')])).toEqual([{ name: 'b', text: '[bloodhound] b can start: a, c approved' }])
  expect(startable([{ ...b, notified: { canStart: true } }, a('approved'), c('approved')])).toEqual([])
  expect(startable([{ ...b, dependsOn: [] }, a('approved')])).toEqual([])
})

test('silent is the one rule behind the howl and the pane', () => {
  expect(silent(pack(), NOW, LIMITS)).toBe(true)
  expect(silent(pack({ lastProgressAt: ago(29) }), NOW, LIMITS)).toBe(false)
  expect(silent(pack({ notified: { howlAt: ago(1) } }), NOW, LIMITS)).toBe(true) // already howled, still silent
  expect(silent(pack({ status: 'review' }), NOW, LIMITS)).toBe(false)
  expect(silent(pack({ lastProgressAt: 'x' }), NOW, LIMITS)).toBe(false)
})

test('a pack that waits for a background task howls four times later, and says so', () => {
  expect(howls([pack({ background: true, lastProgressAt: ago(119) })], NOW, LIMITS)).toEqual([])
  expect(howls([pack({ background: true, lastProgressAt: ago(121) })], NOW, LIMITS)[0]!.text).toContain('121 min (it waits for a background task)')
})
