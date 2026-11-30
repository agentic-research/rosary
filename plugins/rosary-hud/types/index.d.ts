export type Health = 'up' | 'down' | 'unknown'

export type Counts = { ready: number; active: number; blocked: number }

/** The bead the current branch names (`<prefix>-<6 hex>-…`), from `rsry bead review --json`. */
export type BranchBead = {
  id: string
  title: string
  status: string
  priority: number
  issueType: string
  acceptance: string
  prUrl: string | null
}

declare module 'claude-code' {
  interface PluginState {
    'rosary-hud': {
      health: Health
      counts: Counts | null
      bead: BranchBead | null
      isBandHidden: boolean
    }
  }
}
