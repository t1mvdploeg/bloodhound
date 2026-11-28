import type { Register } from 'claude-code'
import { registerPack, packActivate, adoptWorktree } from './lib/pack'
import { registerAlpha, alphaStart } from './lib/alpha'
import { registerPanes, openPanes } from './lib/panes'
import { registerCommands, commandsStart } from './lib/commands'

// Without a role the mod does nothing visible; every hook re-checks the role itself.
export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    // A failing setup step must never keep the session from starting: next always runs (and a throw is swallowed).
    try {
      await commandsStart($)
      await adoptWorktree($)
      await packActivate($)
      await alphaStart($)
      await openPanes($)
    } finally {
      // eslint-disable-next-line no-unsafe-finally
      return next(e)
    }
  })
  registerPack(on)
  registerAlpha(on)
  registerPanes(on)
  registerCommands(on)
}
