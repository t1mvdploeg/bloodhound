import type { Register } from 'claude-code'
import { registerPack, packActivate, adoptWorktree } from './lib/pack'
import { registerAlpha, alphaStart } from './lib/alpha'
import { registerPanes, openPanes } from './lib/panes'
import { registerCommands, commandsStart } from './lib/commands'

// Without a role the mod does nothing visible; every hook re-checks the role itself.
export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await commandsStart($)
    await adoptWorktree($)
    await packActivate($)
    await alphaStart($)
    await openPanes($)
    return next(e)
  })
  registerPack(on)
  registerAlpha(on)
  registerPanes(on)
  registerCommands(on)
}
