import { atom, read, update } from 'claude-code'
import type {
  Color,
  ContextBreakdownDetail,
  EngineInterface,
  Register,
  SessionContextBreakdown,
} from 'claude-code'

import type {
  ContextBreakdownData,
  ContextCategoryEntry,
  ContextSnapshot,
  ContextViewState,
} from '../types'

const PANE_ID = 'context-panel'
const PANE_TITLE = 'Context'
const CMD_NAME = 'ctx'

const snapshotAtom = atom(
  { plugin: 'context-panel', key: 'snapshot' } as const,
  null,
  { shape: 'snapshot-2' },
)

const viewAtom = atom(
  { plugin: 'context-panel', key: 'view' } as const,
  { expanded: [] },
  { shape: 'view-1' },
)

type SectionKey =
  | 'memory_files'
  | 'mcp_tools'
  | 'mcp_tools_deferred'
  | 'mcp_instructions'
  | 'skills'
  | 'custom_agents'
  | 'messages'
  | 'system_tools'
  | 'system_tools_deferred'
  | 'system_prompt'

function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0'
  if (n >= 1_000_000) {
    const m = n / 1_000_000
    return m >= 10 ? `${m.toFixed(1)}M` : `${m.toFixed(2)}M`
  }
  if (n >= 10_000) return `${(n / 1_000).toFixed(0)}k`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return `${Math.round(n)}`
}

function formatUsd(usd: number): string {
  if (usd < 0.01) return `$${usd.toFixed(4)}`
  if (usd < 1) return `$${usd.toFixed(3)}`
  return `$${usd.toFixed(2)}`
}

function formatClock(ms: number | undefined): string | undefined {
  if (ms === undefined || !Number.isFinite(ms)) return undefined
  const d = new Date(ms)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function shortPath(p: string): string {
  const parts = p.split('/')
  if (parts.length <= 2) return p
  return `…/${parts.slice(-2).join('/')}`
}

function pctOf(part: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((part / total) * 100)
}

function usageColor(percent: number): Color {
  if (percent >= 85) return 'error'
  if (percent >= 65) return 'warning'
  return 'success'
}

function categoryColor(cat: ContextCategoryEntry): Color {
  if (cat.id === 'system_prompt') return '#fb923c'
  if (cat.id === 'system_tools') return '#60a5fa'
  if (cat.id === 'messages') return '#f472b6'
  if (cat.color) return cat.color
  if (cat.kind === 'buffer') return 'warning'
  if (cat.kind === 'free') return 'inactive'
  if (cat.kind === 'deferred') return 'subtle'
  return 'claude'
}

function formatEffort(effort?: string | number): string | undefined {
  if (effort === undefined || effort === null) return undefined
  const s = String(effort).trim()
  return s.length > 0 ? s : undefined
}

function formatStatusLine(
  tokens: number | undefined,
  window: number,
  percent: number | undefined,
  breakdown?: ContextBreakdownData,
  model?: string,
  effort?: string,
): string {
  const total = breakdown?.totalTokens ?? tokens
  const max = breakdown?.rawMaxTokens ?? window
  const pct =
    breakdown?.percentage ??
    percent ??
    (total !== undefined && max > 0 ? pctOf(total, max) : undefined)

  const ctxPart =
    total === undefined || pct === undefined
      ? `ctx --/${formatTokens(max)}`
      : `ctx ${pct}% (${formatTokens(total)}/${formatTokens(max)})`

  const modelName = breakdown?.modelLabel ?? model ?? breakdown?.model
  const parts = [ctxPart]
  if (modelName) parts.push(modelName)
  if (effort) parts.push(effort)
  return parts.join(' · ')
}

function toBreakdownData(bd: SessionContextBreakdown): ContextBreakdownData {
  return {
    categories: bd.categories.map(c => ({
      id: c.id,
      name: c.name,
      tokens: c.tokens,
      color: c.color,
      isDeferred: c.isDeferred,
      kind: c.kind,
    })),
    totalTokens: bd.totalTokens,
    rawMaxTokens: bd.rawMaxTokens,
    percentage: bd.percentage,
    model: bd.model,
    modelLabel: bd.modelLabel,
    memoryFiles: bd.memoryFiles.map(f => ({
      path: f.path,
      type: f.type,
      tokens: f.tokens,
    })),
    mcpTools: bd.mcpTools.map(t => ({
      name: t.name,
      serverName: t.serverName,
      tokens: t.tokens,
      isLoaded: t.isLoaded,
    })),
    agents: bd.agents.map(a => ({
      agentType: a.agentType,
      source: a.source,
      tokens: a.tokens,
    })),
    skills: bd.skills
      ? {
          totalSkills: bd.skills.totalSkills,
          includedSkills: bd.skills.includedSkills,
          tokens: bd.skills.tokens,
          skillFrontmatter: bd.skills.skillFrontmatter.map(s => ({
            name: s.name,
            tokens: s.tokens,
          })),
        }
      : undefined,
    autoCompactThreshold: bd.autoCompactThreshold,
    isAutoCompactEnabled: bd.isAutoCompactEnabled,
    systemTools: bd.systemTools?.map(t => ({ name: t.name, tokens: t.tokens })),
    systemPromptSections: bd.systemPromptSections?.map(s => ({
      name: s.name,
      tokens: s.tokens,
    })),
    deferredBuiltinTools: bd.deferredBuiltinTools?.map(t => ({
      name: t.name,
      tokens: t.tokens,
      isLoaded: t.isLoaded,
    })),
    messageBreakdown: bd.messageBreakdown
      ? {
          toolCallTokens: bd.messageBreakdown.toolCallTokens,
          toolResultTokens: bd.messageBreakdown.toolResultTokens,
          attachmentTokens: bd.messageBreakdown.attachmentTokens,
          assistantMessageTokens: bd.messageBreakdown.assistantMessageTokens,
          userMessageTokens: bd.messageBreakdown.userMessageTokens,
          redirectedContextTokens: bd.messageBreakdown.redirectedContextTokens,
          unattributedTokens: bd.messageBreakdown.unattributedTokens,
        }
      : undefined,
  }
}

function buildBarSegments(
  categories: ContextCategoryEntry[],
  maxTokens: number,
  width: number,
): { text: string; color: Color; dim?: boolean }[] {
  const safeWidth = Math.max(12, width)
  if (maxTokens <= 0) {
    return [{ text: '░'.repeat(safeWidth), color: 'inactive', dim: true }]
  }

  const active = categories.filter(
    c => (c.kind === 'used' || c.kind === 'buffer') && c.tokens > 0,
  )
  const raw = active.map(c => ({
    cat: c,
    exact: (c.tokens / maxTokens) * safeWidth,
  }))

  let usedCells = 0
  const allocated = raw.map(item => {
    const cells = Math.min(
      safeWidth - usedCells,
      Math.max(item.exact > 0.2 ? 1 : 0, Math.round(item.exact)),
    )
    usedCells += cells
    return { cat: item.cat, cells }
  })

  const segs: { text: string; color: Color; dim?: boolean }[] = []
  for (const { cat, cells } of allocated) {
    if (cells <= 0) continue
    segs.push({
      text: (cat.kind === 'buffer' ? '▒' : '█').repeat(cells),
      color: categoryColor(cat),
    })
  }
  const freeCells = Math.max(0, safeWidth - usedCells)
  if (freeCells > 0) {
    segs.push({
      text: '░'.repeat(freeCells),
      color: 'inactive',
      dim: true,
    })
  }
  return segs
}

function sectionForCategory(cat: ContextCategoryEntry): SectionKey | null {
  switch (cat.id) {
    case 'memory_files':
    case 'mcp_tools':
    case 'mcp_tools_deferred':
    case 'mcp_instructions':
    case 'skills':
    case 'custom_agents':
    case 'messages':
    case 'system_tools':
    case 'system_tools_deferred':
    case 'system_prompt':
      return cat.id
    default:
      return null
  }
}

function hasDetails(
  key: SectionKey,
  bd: ContextBreakdownData,
): boolean {
  switch (key) {
    case 'memory_files':
      return bd.memoryFiles.length > 0
    case 'mcp_tools':
      return bd.mcpTools.some(t => t.isLoaded) || bd.mcpTools.length > 0
    case 'mcp_tools_deferred':
      return bd.mcpTools.some(t => !t.isLoaded) || bd.mcpTools.length > 0
    case 'mcp_instructions':
      return bd.mcpTools.length > 0
    case 'skills':
      return (bd.skills?.skillFrontmatter.length ?? 0) > 0
    case 'custom_agents':
      return bd.agents.length > 0
    case 'messages':
      return bd.messageBreakdown !== undefined
    case 'system_tools':
      return (bd.systemTools?.length ?? 0) > 0
    case 'system_tools_deferred':
      return (bd.deferredBuiltinTools?.length ?? 0) > 0
    case 'system_prompt':
      return (bd.systemPromptSections?.length ?? 0) > 0
  }
}

async function readInitialEffort($: EngineInterface): Promise<string | undefined> {
  try {
    const val = await $.settings.read({ key: 'effortLevel' })
    if (typeof val === 'string' && val.trim()) return val.trim()
  } catch {
    // ignore if unavailable
  }
  return undefined
}

async function readSessionModel($: EngineInterface): Promise<string | undefined> {
  try {
    const m = await $.session.model()
    if (m && m.trim()) return m.trim()
  } catch {
    // ignore if unavailable
  }
  return undefined
}

// Bumped by every snapshot write so an older, slower refresh cannot overwrite a newer reading.
let refreshSeq = 0

async function refreshSnapshot(
  $: EngineInterface,
  detail: ContextBreakdownDetail = 'summary',
): Promise<ContextSnapshot | null> {
  const seq = ++refreshSeq
  const prev = await read($, snapshotAtom)
  if (prev) {
    await update($, snapshotAtom, cur =>
      cur ? { ...cur, isRefreshing: true, error: undefined } : cur,
    )
  }

  try {
    const [usage, now, sessionModel, settingsEffort] = await Promise.all([
      $.session.usage({ breakdown: detail }),
      $.clock.now(),
      readSessionModel($),
      prev?.effort ? Promise.resolve(prev.effort) : readInitialEffort($),
    ])
    if (seq !== refreshSeq) return null
    const breakdown = usage.context.breakdown
      ? toBreakdownData(usage.context.breakdown)
      : undefined
    const model = breakdown?.modelLabel ?? sessionModel ?? breakdown?.model ?? prev?.model
    const effort = prev?.effort ?? settingsEffort
    const next: ContextSnapshot = {
      tokens: usage.context.tokens,
      window: usage.context.window,
      percent: usage.context.percent,
      model,
      effort,
      breakdown,
      breakdownDetail: breakdown ? detail : undefined,
      costUsd: usage.cost?.usd,
      promptCache: usage.promptCache
        ? { isWarm: usage.promptCache.isWarm, ttl: usage.promptCache.ttl }
        : undefined,
      updatedAt: now,
      isRefreshing: false,
    }
    await update($, snapshotAtom, () => next)
    $.ui.status(
      formatStatusLine(
        next.tokens,
        next.window,
        next.percent,
        next.breakdown,
        next.model,
        next.effort,
      ),
    )
    return next
  } catch (err) {
    if (seq !== refreshSeq) return null
    const message = err instanceof Error ? err.message : String(err)
    await update($, snapshotAtom, cur =>
      cur ? { ...cur, isRefreshing: false, error: message } : cur,
    )
    return null
  }
}

// A compaction opens a new window that has yet to answer, so $.session.usage()
// still reports the last response from before it: shrink the breakdown to the
// size the compaction left instead. The rows that are not the conversation keep
// their tokens, Messages takes the rest, and free space and the percentage
// close around the new total.
export function shrinkBreakdown(
  bd: ContextBreakdownData,
  tokensAfter: number,
): ContextBreakdownData {
  const window = bd.rawMaxTokens
  const isMessages = (c: ContextCategoryEntry) =>
    c.id === 'messages' || c.name.toLowerCase() === 'messages'
  const fixed = bd.categories
    .filter(c => c.kind === 'used' && !isMessages(c))
    .reduce((n, c) => n + c.tokens, 0)
  const buffer = bd.categories
    .filter(c => c.kind === 'buffer')
    .reduce((n, c) => n + c.tokens, 0)
  const ceiling = window > 0 ? window : Math.max(tokensAfter, fixed)
  const total = Math.min(Math.max(tokensAfter, fixed), ceiling)
  const percentage =
    window > 0 ? Math.round((total / window) * 100) : bd.percentage
  return {
    ...bd,
    categories: bd.categories.map(c =>
      isMessages(c)
        ? { ...c, tokens: Math.max(0, total - fixed) }
        : c.kind === 'free'
          ? { ...c, tokens: Math.max(0, window - total - buffer) }
          : c,
    ),
    totalTokens: total,
    percentage,
    messageBreakdown: undefined,
  }
}

async function shrinkSnapshot(
  $: EngineInterface,
  tokensAfter: number,
): Promise<void> {
  refreshSeq += 1 // any refresh still in flight read the window before the compaction
  const now = await $.clock.now()
  await update($, snapshotAtom, cur => {
    if (!cur) return cur
    if (cur.breakdown) {
      const breakdown = shrinkBreakdown(cur.breakdown, tokensAfter)
      return {
        ...cur,
        tokens: breakdown.totalTokens,
        percent: breakdown.percentage,
        breakdown,
        updatedAt: now,
        isRefreshing: false,
        error: undefined,
      }
    }
    const percent =
      cur.window > 0
        ? Math.round((tokensAfter / cur.window) * 100)
        : cur.percent
    return {
      ...cur,
      tokens: tokensAfter,
      percent,
      updatedAt: now,
      isRefreshing: false,
      error: undefined,
    }
  })
  const snap = await read($, snapshotAtom)
  if (snap) {
    $.ui.status(
      formatStatusLine(
        snap.tokens,
        snap.window,
        snap.percent,
        snap.breakdown,
        snap.model,
        snap.effort,
      ),
    )
  }
}

async function toggleSection($: EngineInterface, key: string): Promise<void> {
  await update($, viewAtom, cur => {
    const has = cur.expanded.includes(key)
    return {
      expanded: has
        ? cur.expanded.filter(k => k !== key)
        : [...cur.expanded, key],
    }
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: CMD_NAME,
      description: 'Toggle or refresh the compact Context inspector pane',
    })
    void $.ui.open({ id: PANE_ID, title: PANE_TITLE })
    await refreshSnapshot($, 'summary')
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) {
      const effort = formatEffort(e.effort)
      const prev = await read($, snapshotAtom)
      const model = prev?.breakdown?.modelLabel ?? e.model ?? prev?.model
      if (prev && (prev.effort !== effort || prev.model !== model)) {
        await update($, snapshotAtom, cur =>
          cur ? { ...cur, model, effort } : cur,
        )
        $.ui.status(
          formatStatusLine(
            prev.tokens,
            prev.window,
            prev.percent,
            prev.breakdown,
            model,
            effort,
          ),
        )
      } else if (!prev) {
        $.ui.status(
          formatStatusLine(undefined, 0, undefined, undefined, e.model, effort),
        )
      }
    }
    const result = yield* next(e)
    // session.measure only comes at the end of a main-thread turn: read the
    // window after each response so the pane moves as the turn goes.
    if (!e.agentId && result?.usage) {
      void refreshSnapshot($, 'summary').catch(() => {})
    }
    return result
  })

  on('session.measure', async ($, e, next) => {
    await refreshSnapshot($, 'summary')
    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    const res = await next(e)
    if (!e.agentId && res.skip === undefined) {
      if (res.tokensAfter === undefined) {
        await refreshSnapshot($, 'summary')
      } else {
        await shrinkSnapshot($, res.tokensAfter)
      }
    }
    return res
  })

  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const res = await next(e)
    const arg = e.args.trim().toLowerCase()
    const nextEffort = arg || (await readInitialEffort($))
    const prev = await read($, snapshotAtom)
    if (prev && nextEffort) {
      await update($, snapshotAtom, cur =>
        cur ? { ...cur, effort: nextEffort } : cur,
      )
      $.ui.status(
        formatStatusLine(
          prev.tokens,
          prev.window,
          prev.percent,
          prev.breakdown,
          prev.model,
          nextEffort,
        ),
      )
    }
    return res
  })

  on('command.run', { command: 'model' }, async ($, e, next) => {
    const res = await next(e)
    await refreshSnapshot($, 'summary')
    return res
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      await update($, snapshotAtom, () => null)
      await update($, viewAtom, () => ({ expanded: [] }))
      $.ui.status(undefined)
    }
    return next(e)
  })

  on('command.run', { command: CMD_NAME }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()

    if (arg === 'close' || arg === 'hide') {
      await $.ui.close({ id: PANE_ID })
      return { text: 'Context pane closed.' }
    }

    if (arg === 'exact' || arg === 'full') {
      await $.ui.open({ id: PANE_ID, title: PANE_TITLE })
      await refreshSnapshot($, 'full')
      return { text: 'Context pane refreshed with exact token counts.' }
    }

    if (arg === 'refresh') {
      await $.ui.open({ id: PANE_ID, title: PANE_TITLE })
      await refreshSnapshot($, 'summary')
      return { text: 'Context pane refreshed.' }
    }

    const panes = await $.ui.panes()
    const existing = panes.find(p => p.id === PANE_ID)
    if (existing?.isPlaced && arg === '') {
      await $.ui.close({ id: PANE_ID })
      return { text: 'Context pane closed.' }
    }

    const opened = await $.ui.open({ id: PANE_ID, title: PANE_TITLE })
    await refreshSnapshot($, 'summary')
    return {
      text: opened.isPlaced
        ? 'Context pane opened.'
        : 'Context pane queued (widen terminal or run /ctx).',
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const snap = await read($, snapshotAtom)
    const view = await read($, viewAtom)
    const cols = Math.max(24, e.props.bodyColumns || 38)

    if (!snap) {
      return (
        <Box flexDirection="column" gap="xs">
          <Box justifyContent="space-between">
            <Text weight="semibold">Context</Text>
            <Button
              key="refresh-empty"
              plain
              hotkey="r"
              onPress={() => void refreshSnapshot($, 'summary')}
            >
              Refresh
            </Button>
          </Box>
          <Text dimColor>Waiting for session context data…</Text>
        </Box>
      )
    }

    const bd = snap.breakdown
    const totalTokens = bd?.totalTokens ?? snap.tokens ?? 0
    const maxTokens = bd?.rawMaxTokens ?? snap.window
    const pct =
      bd?.percentage ??
      snap.percent ??
      pctOf(totalTokens, maxTokens)
    const modelName = bd?.modelLabel ?? snap.model ?? bd?.model ?? 'Model'
    const barWidth = Math.max(14, cols - 2)
    const barSegments = bd
      ? buildBarSegments(bd.categories, maxTokens, barWidth)
      : buildBarSegments(
          [
            {
              id: 'messages',
              name: 'Used',
              tokens: totalTokens,
              color: usageColor(pct),
              isDeferred: false,
              kind: 'used',
            },
          ],
          maxTokens,
          barWidth,
        )

    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column" gap="xs">
          <Box justifyContent="space-between">
            <Text weight="semibold">Context</Text>
            <Text color={usageColor(pct)} weight="semibold" tabular>
              {pct}%
            </Text>
          </Box>
          <Text wrap="clip">
            {barSegments.map(seg => (
              <Text color={seg.color} dimColor={seg.dim}>
                {seg.text}
              </Text>
            ))}
          </Text>
          <Text dimColor size="caption" tabular>
            {formatTokens(totalTokens)} / {formatTokens(maxTokens)} · {modelName}
          </Text>
        </Box>
      )
    }

    const activeCategories = (bd?.categories ?? []).filter(
      c => c.kind !== 'deferred' && c.tokens > 0,
    )
    const deferredCategories = (bd?.categories ?? []).filter(
      c => c.kind === 'deferred' && c.tokens > 0,
    )

    const renderDetails = (key: SectionKey) => {
      if (!bd) return null
      switch (key) {
        case 'memory_files':
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {bd.memoryFiles.map(file => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption" wrap="truncate-end">
                    [{file.type}] {shortPath(file.path)}
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(file.tokens)}
                  </Text>
                </Box>
              ))}
            </Box>
          )

        case 'mcp_tools':
        case 'mcp_tools_deferred':
        case 'mcp_instructions': {
          const onlyDeferred = key === 'mcp_tools_deferred'
          const onlyLoaded = key === 'mcp_tools'
          const filtered = bd.mcpTools.filter(t =>
            onlyDeferred ? !t.isLoaded : onlyLoaded ? t.isLoaded : true,
          )
          const list = filtered.length > 0 ? filtered : bd.mcpTools
          const byServer = new Map<
            string,
            { loaded: number; total: number; tokens: number }
          >()
          for (const t of list) {
            const cur = byServer.get(t.serverName) ?? {
              loaded: 0,
              total: 0,
              tokens: 0,
            }
            cur.total += 1
            if (t.isLoaded) cur.loaded += 1
            cur.tokens += t.tokens
            byServer.set(t.serverName, cur)
          }
          const rows = [...byServer.entries()].sort(
            (a, b) => b[1].tokens - a[1].tokens,
          )
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {rows.map(([server, info]) => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption" wrap="truncate-end">
                    {server} (
                    {onlyDeferred
                      ? `${info.total} deferred`
                      : `${info.loaded}/${info.total}`}
                    )
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(info.tokens)}
                  </Text>
                </Box>
              ))}
            </Box>
          )
        }

        case 'system_tools_deferred': {
          const deferred = [...(bd.deferredBuiltinTools ?? [])]
            .filter(t => !t.isLoaded)
            .sort((a, b) => b.tokens - a.tokens)
          const top = deferred.slice(0, 10)
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {top.map(t => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption" wrap="truncate-end">
                    {t.name}
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(t.tokens)}
                  </Text>
                </Box>
              ))}
              {deferred.length > top.length && (
                <Text dimColor size="caption">
                  +{deferred.length - top.length} more
                </Text>
              )}
            </Box>
          )
        }

        case 'skills': {
          const skills = bd.skills
          if (!skills) return null
          const top = [...skills.skillFrontmatter]
            .sort((a, b) => b.tokens - a.tokens)
            .slice(0, 12)
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {top.map(s => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption" wrap="truncate-end">
                    /{s.name}
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(s.tokens)}
                  </Text>
                </Box>
              ))}
              {skills.skillFrontmatter.length > top.length && (
                <Text dimColor size="caption">
                  +{skills.skillFrontmatter.length - top.length} more
                </Text>
              )}
            </Box>
          )
        }

        case 'custom_agents':
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {bd.agents.map(a => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption" wrap="truncate-end">
                    {a.agentType}
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(a.tokens)}
                  </Text>
                </Box>
              ))}
            </Box>
          )

        case 'messages': {
          const mb = bd.messageBreakdown
          if (!mb) return null
          const entries: [string, number][] = [
            ['User', mb.userMessageTokens],
            ['Assistant', mb.assistantMessageTokens],
            ['Tool calls', mb.toolCallTokens],
            ['Tool results', mb.toolResultTokens],
            ['Attachments', mb.attachmentTokens],
            ['Redirected', mb.redirectedContextTokens],
          ]
          const parts = entries.filter(([, v]) => v > 0)
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {parts.map(([label, toks]) => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption">
                    {label}
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(toks)}
                  </Text>
                </Box>
              ))}
            </Box>
          )
        }

        case 'system_tools': {
          const tools = [...(bd.systemTools ?? [])].slice(0, 10)
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {tools.map(t => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption" wrap="truncate-end">
                    {t.name}
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(t.tokens)}
                  </Text>
                </Box>
              ))}
              {(bd.systemTools?.length ?? 0) > tools.length && (
                <Text dimColor size="caption">
                  +{(bd.systemTools?.length ?? 0) - tools.length} more
                </Text>
              )}
            </Box>
          )
        }

        case 'system_prompt': {
          const sections = [...(bd.systemPromptSections ?? [])].slice(0, 10)
          return (
            <Box flexDirection="column" paddingLeft={2}>
              {sections.map(s => (
                <Box justifyContent="space-between" gap={1}>
                  <Text dimColor size="caption" wrap="truncate-end">
                    {s.name}
                  </Text>
                  <Text dimColor size="caption" tabular>
                    {formatTokens(s.tokens)}
                  </Text>
                </Box>
              ))}
            </Box>
          )
        }
      }
    }

    return (
      <Box flexDirection="column" gap="xs">
        <Box flexDirection="column">
          <Box justifyContent="space-between">
            <Text weight="semibold" wrap="truncate-end">
              {modelName}
            </Text>
            <Text color={usageColor(pct)} weight="semibold" tabular>
              {pct}%
            </Text>
          </Box>
          <Box justifyContent="space-between">
            <Text dimColor size="caption" tabular>
              {formatTokens(totalTokens)} / {formatTokens(maxTokens)} tokens
            </Text>
            <Text dimColor size="caption">
              {snap.breakdownDetail === 'full' ? 'exact' : 'est'}
              {snap.isRefreshing ? ' · …' : ''}
            </Text>
          </Box>
        </Box>

        <Text wrap="clip">
          {barSegments.map(seg => (
            <Text color={seg.color} dimColor={seg.dim}>
              {seg.text}
            </Text>
          ))}
        </Text>

        <Box flexDirection="column" overflowY="scroll" paddingRight={1}>
          {activeCategories.map((cat, idx) => {
            const sec = bd ? sectionForCategory(cat) : null
            const expandable = sec !== null && bd !== undefined && hasDetails(sec, bd)
            const isOpen = sec !== null && view.expanded.includes(sec)
            const share = pctOf(cat.tokens, maxTokens)
            const dot = cat.kind === 'free' ? '○' : cat.kind === 'buffer' ? '▒' : '●'

            return (
              <Box flexDirection="column">
                <Box justifyContent="space-between" gap={1}>
                  {expandable && sec ? (
                    <Button
                      key={`sec-${sec}`}
                      plain
                      onPress={() => void toggleSection($, sec)}
                    >
                      <Text color={categoryColor(cat)}>{dot} </Text>
                      <Text>{isOpen ? '▾ ' : '▸ '}</Text>
                      <Text>{cat.name}</Text>
                    </Button>
                  ) : (
                    <Text wrap="truncate-end" dimColor={cat.kind === 'free'}>
                      <Text color={categoryColor(cat)}>{dot} </Text>
                      {cat.name}
                    </Text>
                  )}
                  <Text
                    dimColor={cat.kind === 'free'}
                    size="caption"
                    tabular
                  >
                    {formatTokens(cat.tokens)} ({share}%)
                  </Text>
                </Box>
                {expandable && isOpen && sec && renderDetails(sec)}
                {idx === activeCategories.length - 1 &&
                  deferredCategories.length > 0 && (
                    <Box flexDirection="column" marginTop="xs">
                      <Text dimColor size="caption">
                        Deferred (on demand)
                      </Text>
                      {deferredCategories.map(d => {
                        const dSec = bd ? sectionForCategory(d) : null
                        const dExpandable =
                          dSec !== null &&
                          bd !== undefined &&
                          hasDetails(dSec, bd)
                        const dOpen =
                          dSec !== null && view.expanded.includes(dSec)

                        return (
                          <Box flexDirection="column">
                            <Box justifyContent="space-between" gap={1}>
                              {dExpandable && dSec ? (
                                <Button
                                  key={`sec-${dSec}`}
                                  plain
                                  dimColor
                                  onPress={() => void toggleSection($, dSec)}
                                >
                                  <Text dimColor size="caption">
                                    · {dOpen ? '▾ ' : '▸ '}
                                    {d.name}
                                  </Text>
                                </Button>
                              ) : (
                                <Text
                                  dimColor
                                  size="caption"
                                  wrap="truncate-end"
                                >
                                  · {d.name}
                                </Text>
                              )}
                              <Text dimColor size="caption" tabular>
                                {formatTokens(d.tokens)}
                              </Text>
                            </Box>
                            {dExpandable && dOpen && dSec && renderDetails(dSec)}
                          </Box>
                        )
                      })}
                    </Box>
                  )}
              </Box>
            )
          })}

          <Box flexDirection="column" marginTop="xs">
            {bd && (
              <Box justifyContent="space-between">
                <Text dimColor size="caption">
                  Auto-compact
                </Text>
                <Text dimColor size="caption" tabular>
                  {bd.isAutoCompactEnabled
                    ? bd.autoCompactThreshold
                      ? `on @ ${formatTokens(bd.autoCompactThreshold)}`
                      : 'on'
                    : 'off'}
                </Text>
              </Box>
            )}
            {snap.promptCache && (
              <Box justifyContent="space-between">
                <Text dimColor size="caption">
                  Prompt cache
                </Text>
                <Text
                  color={snap.promptCache.isWarm ? 'success' : 'inactive'}
                  size="caption"
                >
                  {snap.promptCache.isWarm ? 'warm' : 'cold'} ({snap.promptCache.ttl})
                </Text>
              </Box>
            )}
            {snap.costUsd !== undefined && (
              <Box justifyContent="space-between">
                <Text dimColor size="caption">
                  Session cost
                </Text>
                <Text dimColor size="caption" tabular>
                  {formatUsd(snap.costUsd)}
                </Text>
              </Box>
            )}
            {formatClock(snap.updatedAt) !== undefined && (
              <Box justifyContent="space-between">
                <Text dimColor size="caption">
                  Updated
                </Text>
                <Text dimColor size="caption" tabular>
                  {formatClock(snap.updatedAt)}
                </Text>
              </Box>
            )}
            {snap.error && (
              <Text color="error" size="caption" wrap="truncate-end">
                {snap.error}
              </Text>
            )}
          </Box>
        </Box>

        <Box justifyContent="space-between" gap="xs">
          <Box gap="xs">
            <Button
              key="refresh"
              plain
              hotkey="r"
              onPress={() => void refreshSnapshot($, 'summary')}
            >
              [r] Refresh
            </Button>
            <Button
              key="exact"
              plain
              hotkey="e"
              onPress={() => void refreshSnapshot($, 'full')}
            >
              [e] Exact
            </Button>
          </Box>
          <Button
            key="close"
            plain
            role="dismiss"
            onPress={() => void $.ui.close({ id: PANE_ID })}
          >
            Close
          </Button>
        </Box>
      </Box>
    )
  })
}
