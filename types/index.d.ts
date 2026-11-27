// Contract of the watchdog plugin: nouns added to `$` come here in later tasks.
export type WatchdogRole = 'alpha' | 'pack'

declare module 'claude-code' {
  interface PluginState {
    watchdog: {
      role: { role: 'alpha' | 'pack' | 'none'; run: string | null; name: string | null }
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
