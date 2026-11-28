// Contract of the bloodhound plugin: nouns added to `$` come here in later tasks.
export type BloodhoundRole = 'alpha' | 'pack'

declare module 'claude-code' {
  interface PluginState {
    bloodhound: {
      role: { role: 'alpha' | 'pack' | 'retired' | 'none'; run: string | null; name: string | null }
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
