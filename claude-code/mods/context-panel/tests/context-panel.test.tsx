import { expect, mock, test } from 'claude-code/testing'
import type { SessionContextBreakdown } from 'claude-code'

const PANE = {
  plugin: 'context-panel',
  component: 'Pane',
  requestId: 'context-panel',
  props: {
    title: 'Context',
    isFocused: true,
    bodyColumns: 42,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 24 },
    view: {},
  },
} as const

function sampleBreakdown(): SessionContextBreakdown {
  return {
    categories: [
      {
        id: 'system_prompt',
        name: 'System prompt',
        tokens: 4_200,
        color: 'promptBorder',
        isDeferred: false,
        kind: 'used',
      },
      {
        id: 'memory_files',
        name: 'Memory files',
        tokens: 2_800,
        color: 'remember',
        isDeferred: false,
        kind: 'used',
      },
      {
        id: 'mcp_tools',
        name: 'MCP tools',
        tokens: 8_000,
        color: 'permission',
        isDeferred: false,
        kind: 'used',
      },
      {
        id: 'messages',
        name: 'Messages',
        tokens: 45_000,
        color: 'claude',
        isDeferred: false,
        kind: 'used',
      },
      {
        id: 'autocompact_buffer',
        name: 'Autocompact buffer',
        tokens: 20_000,
        color: 'warning',
        isDeferred: false,
        kind: 'buffer',
      },
      {
        id: 'free_space',
        name: 'Free space',
        tokens: 120_000,
        color: 'inactive',
        isDeferred: false,
        kind: 'free',
      },
    ],
    totalTokens: 80_000,
    maxTokens: 200_000,
    rawMaxTokens: 200_000,
    autocompactSource: 'model-default',
    percentage: 40,
    gridRows: [],
    model: 'claude-sonnet-4-6',
    modelLabel: 'Sonnet 4.6',
    memoryFiles: [
      { path: '/repo/CLAUDE.md', type: 'Project', tokens: 2_800 },
    ],
    mcpTools: [
      {
        name: 'mcp__linear__list_issues',
        serverName: 'linear',
        tokens: 8_000,
        isLoaded: true,
      },
    ],
    agents: [],
    autoCompactThreshold: 180_000,
    isAutoCompactEnabled: true,
    apiUsage: null,
    messageBreakdown: {
      toolCallTokens: 10_000,
      toolResultTokens: 20_000,
      attachmentTokens: 0,
      assistantMessageTokens: 10_000,
      userMessageTokens: 5_000,
      redirectedContextTokens: 0,
      unattributedTokens: 0,
      toolCallsByType: [],
      attachmentsByType: [],
    },
  }
}

test('renders compact context breakdown, expands details, and updates compact status line on every surface', async ($, on) => {
  const statusUpdates: (string | undefined)[] = []
  const breakdown = sampleBreakdown()
  mock.clock(on, { now: 10_000 })

  on('command.register', () => ({ value: { command: 'ctx' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', (_, e) => {
    statusUpdates.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'claude-sonnet-4-6' }))
  on('settings.read', () => ({ value: { effortLevel: 'xhigh' } }))
  on('session.usage', () => ({
    value: {
      startedAt: 1_000,
      context: {
        tokens: 60_000,
        window: 200_000,
        percent: 30,
        breakdown,
      },
      rateLimits: [],
      cost: { usd: 0.125 },
      promptCache: { isWarm: true, ttl: '5m' },
    },
  }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(statusUpdates.at(-1)).toBe('ctx 40% (80k/200k) · Sonnet 4.6 · xhigh')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /Sonnet 4\.6/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /40%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /80k .* 200k tokens/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /CLAUDE\.md/ })).toBeUndefined()

    await ui.press({ key: 'sec-memory_files' })
    expect(await ui.find({ type: 'Text', text: /CLAUDE\.md/ })).toBeDefined()

    await ui.press({ key: 'sec-memory_files' })
    expect(await ui.find({ type: 'Text', text: /CLAUDE\.md/ })).toBeUndefined()

    await ui.unmount()
  }
})

test('bar fills a wide pane up to two columns from the right edge', async ($, on) => {
  mock.clock(on, { now: 10_000 })
  on('command.register', () => ({ value: { command: 'ctx' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'claude-sonnet-4-6' }))
  on('settings.read', () => ({ value: { effortLevel: 'high' } }))
  on('session.usage', () => ({
    value: {
      startedAt: 1_000,
      context: {
        tokens: 60_000,
        window: 200_000,
        percent: 30,
        breakdown: sampleBreakdown(),
      },
      rateLimits: [],
    },
  }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({
    ...PANE,
    props: { ...PANE.props, bodyColumns: 80 },
    surface: 'terminal',
  })

  expect(await ui.find({ type: 'Text', text: /^[█▒░]{78}$/ })).toBeDefined()
  await ui.unmount()
})

test('handles /ctx exact refresh command', async ($, on) => {
  const detailsSeen: (string | undefined)[] = []
  mock.clock(on, { now: 10_000 })
  on('command.register', () => ({ value: { command: 'ctx' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'claude-sonnet-4-6' }))
  on('settings.read', () => ({ value: { effortLevel: 'high' } }))
  on('session.usage', (_, e) => {
    detailsSeen.push(e.breakdown)
    return {
      value: {
        startedAt: 1_000,
        context: {
          tokens: 60_000,
          window: 200_000,
          percent: 30,
          breakdown: sampleBreakdown(),
        },
        rateLimits: [],
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const res = await $.command.run({
    command: 'ctx',
    args: 'exact',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  })

  expect(res.text).toContain('exact')
  expect(detailsSeen).toContain('full')
})

test('declines old state shape cleanly', async ($, on) => {
  on('state.get', () => ({
    value: { value: { legacy: true }, version: 1 },
  }))

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Waiting for session context data/ })).toBeDefined()
  await ui.unmount()
})

test('refreshes the pane and status line on every session.measure event, even without a context change flag', async ($, on) => {
  const statusUpdates: (string | undefined)[] = []
  let tokens = 60_000
  let breakdown = sampleBreakdown()
  mock.clock(on, { now: 10_000 })

  on('command.register', () => ({ value: { command: 'ctx' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', (_, e) => {
    statusUpdates.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'claude-sonnet-4-6' }))
  on('settings.read', () => ({ value: { effortLevel: 'xhigh' } }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('session.usage', () => ({
    value: {
      startedAt: 1_000,
      context: {
        tokens,
        window: 200_000,
        percent: Math.round((tokens / 200_000) * 100),
        breakdown,
      },
      rateLimits: [],
      cost: { usd: 0.125 },
      promptCache: { isWarm: true, ttl: '5m' },
    },
  }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(statusUpdates.at(-1)).toBe('ctx 40% (80k/200k) · Sonnet 4.6 · xhigh')

  tokens = 110_000
  breakdown = { ...sampleBreakdown(), totalTokens: 110_000, percentage: 55 }
  await $.session.measure({
    context: { tokens: 110_000, window: 200_000, percent: 55 },
    changed: ['rateLimits'],
  })

  expect(statusUpdates.at(-1)).toBe('ctx 55% (110k/200k) · Sonnet 4.6 · xhigh')

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /55%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /110k .* 200k tokens/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Updated/ })).toBeDefined()
  await ui.unmount()
})
