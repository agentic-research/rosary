# rosary-hud

Rosary in the Claude Code interface.

- **Status line:** keeps your existing `statusLine` script's line and adds `● rsry down` whenever the rsry MCP server at `127.0.0.1:8383` stops answering. A toast says how to restart it (`launchctl kickstart -k gui/$(id -u)/com.rosary.serve`, then `/mcp`).
- **Band above the prompt:** when the branch is named after a bead (`<prefix>-<6 hex>-…`), shows its id, priority, type, status and title on one line, its close condition on a second while it is open, and a link to its PR. A done or closed bead collapses to one dim line. Bead counts stay in your statusLine, not the band. `Hide` dismisses it for the session.
- **`/bead [id]`:** prints a bead (or the branch's) with its close condition, PR and files.
- **Guards:** refuses a Bash call that runs the `bd` CLI (rosary owns the bead store, ADR-0014) or `git add -A` / `--all` / `.` (stage explicit paths).

It reads everything through the `rsry` CLI (`rsry bead review <id> --json`) every 15 seconds and after each turn, so it needs no server for anything but the health check.

## Install

```
/plugin install rosary-hud --marketplace agentic-research/rosary
```

Needs `rsry` on `PATH` (`task install` in this repo puts it in `~/.local/bin`).

## Develop

```
claude plugin validate plugins/rosary-hud
claude plugin test plugins/rosary-hud
```

The engine writes `.claude-plugin/types/` (the API types `tsconfig.json` extends) when it
loads the mod; it is git-ignored. The guards match a command, not text that mentions one:
a commit message or doc that quotes the refused command passes.
