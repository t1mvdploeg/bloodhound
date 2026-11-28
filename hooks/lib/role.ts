import type { Role } from './types'
import { safeId } from './runs'

type Dollar = {
  env: { get: (n: string) => Promise<string | undefined> }
  state: { get: (ref: any) => Promise<{ value: any }>; set: (ref: any, value: any) => Promise<any> }
}
export type RoleInfo = { role: Role; run: string | null; name: string | null }


export async function getRole($: Dollar): Promise<RoleInfo> {
  const { value } = await $.state.get({ plugin: 'bloodhound', key: 'role' })
  if (value) return value as RoleInfo
  const role = await $.env.get('BLOODHOUND_ROLE')
  if (role !== 'alpha' && role !== 'pack') return { role: 'none', run: null, name: null }
  // Unsafe ids in the env would throw inside every hook; treat them as no role.
  try {
    const run = await $.env.get('BLOODHOUND_RUN'), name = await $.env.get('BLOODHOUND_NAME')
    return { role, run: run ? safeId(run) : null, name: name ? safeId(name) : null }
  } catch { return { role: 'none', run: null, name: null } }
}
export async function setRole($: Dollar, r: RoleInfo): Promise<void> {
  await $.state.set({ plugin: 'bloodhound', key: 'role' }, r)
}
