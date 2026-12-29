// Contract of the bloodhound plugin: nouns added to `$` come here in later tasks.
export type BloodhoundRole = 'alpha' | 'pack'

declare module 'claude-code' {
  interface PluginState {
    bloodhound: {
      role: { role: 'alpha' | 'pack' | 'retired' | 'none'; run: string | null; name: string | null }
      // The test command and folder of each pack as the alpha registered them, per hunt: pack files can be written by the packs.
      registered: null | { run: string; packs: Record<string, { kind: string; verify: string | null; verifyBy: string | null; cwd: string | null }> }
      // What the panes show, refreshed by a timer from the run folder; `ok: false` means the folder could not be read.
      view: null | {
        role: 'alpha' | 'pack'
        ok: boolean
        run: string
        goal: string
        name: string | null
        alpha: unknown // an AlphaFile (hooks/lib/types.ts); the contract cannot import
        packs: unknown[] // PackFile[]
      }
    }
  }
}
