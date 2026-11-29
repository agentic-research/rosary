import { expect, test } from 'claude-code/testing'

// The engine stands beneath the plugin: a call that reaches it ran.
const RAN = { result: { text: 'ran' } }

const denied = [
  'bd list',
  'cd ~/remotes/art/rosary && bd ready',
  'git status; bd show rosary-04fa73',
  'git add -A',
  'git add --all',
  'git add .',
  'git -C ~/remotes/art/rosary add -A',
  'cd ~/remotes/art/rosary && git add -A',
  'git status\ngit add .',
]

const allowed = [
  'rsry bead list --ready',
  'echo bd is not run here',
  'git add src/import.rs src/store.rs',
  'git add ./src/main.rs',
  'ls bd-notes/',
  'git commit -m "refuse git add -A in hooks"',
  "echo 'bd / git add -A guards' > notes.md",
]

for (const command of denied) {
  test(`denies: ${command}`, async ($, on) => {
    on('tool.call', () => RAN)
    const r = await $.tool.call({ tool: 'Bash', command })
    expect(r.deny ?? '').toContain('rosary-hud')
  })
}

for (const command of allowed) {
  test(`allows: ${command}`, async ($, on) => {
    on('tool.call', () => RAN)
    const r = await $.tool.call({ tool: 'Bash', command })
    expect(r.deny).toBeUndefined()
  })
}
