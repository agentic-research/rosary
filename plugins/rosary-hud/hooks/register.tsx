import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BranchBead, Counts, Health } from '../types'

// Values the drawing reads. They live in $.state so a hot reload keeps them.
const health = atom({ plugin: 'rosary-hud', key: 'health' } as const, 'unknown' as Health)
const counts = atom({ plugin: 'rosary-hud', key: 'counts' } as const, null as Counts | null)
const bead = atom({ plugin: 'rosary-hud', key: 'bead' } as const, null as BranchBead | null)
const isBandHidden = atom({ plugin: 'rosary-hud', key: 'isBandHidden' } as const, false)

const RSRY = 'rsry'
const MCP_URL = 'http://127.0.0.1:8383/mcp'
const REFRESH_MS = 15_000
const RESTART = 'launchctl kickstart -k gui/$(id -u)/com.rosary.serve'

// DESIGN.md palette, the same as ~/.claude/statusline-rosary.sh.
const SAGE = '#73b873'
const AMBER = '#e09452'
const TEAL = '#66ada6'
const LAVENDER = '#9473c7'

/** A branch named after a bead: `<prefix>-<6 hex>` then `-…` or the end. */
const BRANCH_BEAD = /^([a-z][a-z0-9.-]*?-[0-9a-f]{6})(?:-|$)/

/** The bd CLI as a command (start of a line or after a separator), never a substring. */
const BD_CLI = /(^|[;&|(]\s*|\n\s*)bd(\s|$)/
/** `git add -A`, `git add --all` or `git add .` as a command (anchored like BD_CLI) —
 *  sweeps in secrets and binaries. Text that only mentions it (a commit message, a doc) passes. */
const GIT_ADD_ALL = /(^|[;&|(]\s*|\n\s*)git\s+(-C\s+\S+\s+)?add\s+(-A|--all|\.)(\s|$)/

async function isServerUp($: EngineInterface): Promise<boolean> {
  try {
    // Any HTTP answer means the server is listening; a bare probe gets 406.
    await $.http.fetch(MCP_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    return true
  } catch {
    return false
  }
}

async function readCounts($: EngineInterface): Promise<Counts | null> {
  const run = await $.process.run([RSRY, 'status', '--json'], { timeoutMs: 10_000 })
  if (run.exitCode !== 0) return null
  const all = JSON.parse(run.stdout)
  // Scope to this checkout's repo when rsry knows it; the fleet total otherwise.
  const top = await $.process.run(['git', 'rev-parse', '--show-toplevel'], { timeoutMs: 5_000 })
  const name = top.exitCode === 0 ? top.stdout.trim().split('/').pop() : undefined
  const json = (name !== undefined && all.repos?.[name]) || all
  return {
    ready: Number(json.dispatchable ?? 0),
    active: Number(json.in_progress ?? 0),
    blocked: Number(json.blocked ?? 0),
  }
}

async function readBranchBead($: EngineInterface): Promise<BranchBead | null> {
  const branch = await $.process.run(['git', 'branch', '--show-current'], { timeoutMs: 5_000 })
  const id = branch.exitCode === 0 ? BRANCH_BEAD.exec(branch.stdout.trim())?.[1] : undefined
  if (id === undefined) return null
  const review = await $.process.run([RSRY, 'bead', 'review', id, '--json'], { timeoutMs: 10_000 })
  if (review.exitCode !== 0) return null
  const b = JSON.parse(review.stdout).bead
  return {
    id: b.id,
    title: b.title,
    status: b.status,
    priority: Number(b.priority ?? 2),
    issueType: b.issue_type ?? 'task',
    acceptance: b.acceptance_criteria ?? '',
    prUrl: b.pr_url ?? null,
  }
}

async function refresh($: EngineInterface): Promise<void> {
  const isUp = await isServerUp($)
  const was = await read($, health)
  await update($, health, () => (isUp ? 'up' : 'down'))
  if (was === 'up' && !isUp) {
    $.ui.toast(`rsry MCP server is down — rsry_* tools will fail. Restart: ${RESTART}, then /mcp`)
  }
  // Each read stands alone: a failing one keeps the last good value.
  try {
    const c = await readCounts($)
    if (c !== null) await update($, counts, () => c)
  } catch {}
  try {
    const b = await readBranchBead($)
    await update($, bead, () => b)
  } catch {}
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'bead',
      description: "Show a bead (an id, or the current branch's bead) with its close condition.",
      argumentHint: '[bead-id]',
    })
    void refresh($)
    $.clock.every(REFRESH_MS, () => refresh($))
    return next(e)
  })

  // Re-read after each turn too: a commit or a bead write may have changed things.
  on('turn.complete', async ($, e, next) => {
    void refresh($)
    return next(e)
  })

  // --- Guards for two standing rules -------------------------------------------
  on('tool.call', { tool: 'Bash' }, ($, e, next) => {
    if (BD_CLI.test(e.command)) {
      return {
        deny:
          'rosary-hud: never use the bd CLI — rosary owns the bead store (ADR-0014). ' +
          'Use the rsry CLI (`rsry bead …`) or the rsry_* MCP tools.',
      }
    }
    if (GIT_ADD_ALL.test(e.command)) {
      return {
        deny:
          'rosary-hud: stage explicit paths — `git add -A` / `--all` / `.` can sweep in ' +
          'secrets and binaries. Name the files: `git add path/a path/b`.',
      }
    }
    return next(e)
  })

  // --- /bead ------------------------------------------------------------------
  on('command.run', { command: 'bead' }, async ($, e) => {
    const arg = String(e.args ?? '').trim()
    let id = arg
    if (id === '') {
      const b = await read($, bead)
      if (b === null) return { text: "This branch doesn't name a bead. Pass an id: /bead rosary-04fa73" }
      id = b.id
    }
    const run = await $.process.run([RSRY, 'bead', 'review', id, '--json'], { timeoutMs: 10_000 })
    if (run.exitCode !== 0) return { text: `rsry couldn't find ${id}: ${run.stderr.trim().slice(0, 200)}` }
    const b = JSON.parse(run.stdout).bead
    const lines = [
      `**${b.id}** · P${b.priority} ${b.issue_type} · ${b.status}`,
      `${b.title}`,
      '',
      `**Close when:** ${b.acceptance_criteria || '(no close condition)'}`,
    ]
    if (b.pr_url) lines.push('', `PR: ${b.pr_url}`)
    if (b.files?.length) lines.push('', `Files: ${b.files.join(', ')}`)
    return { text: lines.join('\n') }
  })

  // --- Status line: keep the existing script's line, add server health --------
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const h = await read($, health)
    const mark =
      h === 'down' ? `\u001b[38;2;209;128;148m● rsry down\u001b[0m` : h === 'up' ? '' : ''
    if (mark === '') return next(e)
    const text = e.props.text === null ? mark : `${e.props.text}  ${mark}`
    return next({ ...e, props: { ...e.props, text } })
  })

  // --- Band above the prompt: the branch's bead and its close condition -------
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const b = await read($, bead)
    if (e.props.hasSurvey || b === null || (await read($, isBandHidden))) return next(e)
    const c = await read($, counts)
    const { Box, Text, Button, Link } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Box>
          <Text color={LAVENDER}>◆ {b.id} </Text>
          <Text dimColor>
            P{b.priority} {b.issueType} · {b.status}{' '}
          </Text>
          <Text>{b.title}</Text>
        </Box>
        <Text dimColor maxLines={2}>
          close when: {b.acceptance || '(no close condition — the close gate will refuse this bead)'}
        </Text>
        <Box>
          {c !== null ? (
            <Text>
              <Text color={SAGE}>{c.ready} ready</Text>
              <Text dimColor> · </Text>
              <Text color={AMBER}>{c.active} active</Text>
              <Text dimColor> · </Text>
              <Text color={TEAL}>{c.blocked} blocked </Text>
            </Text>
          ) : null}
          {b.prUrl ? <Link href={b.prUrl} label="PR" /> : null}
          <Button key="hide" label="Hide" onPress={() => update($, isBandHidden, () => true)} />
        </Box>
      </Box>
    )
  })
}
