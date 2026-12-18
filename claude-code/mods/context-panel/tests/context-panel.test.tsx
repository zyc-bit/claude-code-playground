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
    rateLimits: [],
    changed: ['rateLimits'],
  } as never)

  expect(statusUpdates.at(-1)).toBe('ctx 55% (110k/200k) · Sonnet 4.6 · xhigh')

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /55%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /110k .* 200k tokens/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Updated/ })).toBeDefined()
  await ui.unmount()
})

const settle = () => new Promise<void>(done => { (globalThis as unknown as { setTimeout: (fn: () => void, ms: number) => void }).setTimeout(() => done(), 20) })

test('refreshes after each main-thread response as the turn goes, not only at turn end', async ($, on) => {
  const statusUpdates: (string | undefined)[] = []
  let usageCalls = 0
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
  on('turn.step', async function* (_$, e) {
    return {
      turnId: e.turnId,
      index: e.index,
      answer: '',
      toolUses: [],
      stopReason: 'tool_use',
      usage: { input_tokens: 1, output_tokens: 1 },
    } as never
  })
  on('session.usage', () => {
    usageCalls += 1
    return {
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
    }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(statusUpdates.at(-1)).toBe('ctx 40% (80k/200k) · Sonnet 4.6 · xhigh')
  const callsAfterStart = usageCalls

  // The turn is still running: no session.measure fires between its requests.
  tokens = 100_000
  breakdown = { ...sampleBreakdown(), totalTokens: 100_000, percentage: 50 }
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-sonnet-4-6', effort: 'xhigh', messageCount: 4 } as never)) {
    // drain the step
  }
  await settle()

  expect(usageCalls).toBe(callsAfterStart + 1)
  expect(statusUpdates.at(-1)).toBe('ctx 50% (100k/200k) · Sonnet 4.6 · xhigh')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /50%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /100k .* 200k tokens/ })).toBeDefined()
  await ui.unmount()

  // A subagent's request fills its own window: no refresh here.
  tokens = 190_000
  breakdown = { ...sampleBreakdown(), totalTokens: 190_000, percentage: 95 }
  for await (const _ of $.turn.step({ turnId: 't1', index: 1, model: 'claude-sonnet-4-6', effort: 'xhigh', messageCount: 5, agentId: 'a1' } as never)) {
    // drain the step
  }
  await settle()
  expect(usageCalls).toBe(callsAfterStart + 1)
  expect(statusUpdates.at(-1)).toBe('ctx 50% (100k/200k) · Sonnet 4.6 · xhigh')
})

test('a compaction shrinks the snapshot to the size the event carries without reading the old window', async ($, on) => {
  const statusUpdates: (string | undefined)[] = []
  let usageCalls = 0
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
  on('session.compact', () => ({ messages: [{ role: 'user', text: 'summary', toolUses: [] }], tokensAfter: 31_120 }))
  on('session.usage', () => {
    usageCalls += 1
    return {
      value: {
        startedAt: 1_000,
        context: {
          tokens: 80_000,
          window: 200_000,
          percent: 40,
          breakdown: sampleBreakdown(),
        },
        rateLimits: [],
        cost: { usd: 0.125 },
        promptCache: { isWarm: true, ttl: '5m' },
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(statusUpdates.at(-1)).toBe('ctx 40% (80k/200k) · Sonnet 4.6 · xhigh')
  const callsAfterStart = usageCalls

  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as never)

  expect(usageCalls).toBe(callsAfterStart) // the engine has not answered since: nothing new to read
  expect(statusUpdates.at(-1)).toBe('ctx 16% (31k/200k) · Sonnet 4.6 · xhigh')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /16%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /31k .* 200k tokens/ })).toBeDefined()
  await ui.unmount()
})

test('a compaction without tokensAfter refreshes, and a vetoed one leaves the snapshot alone', async ($, on) => {
  const statusUpdates: (string | undefined)[] = []
  let usageCalls = 0
  let skip = false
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
  // A compaction without tokensAfter (precompute): ask the engine as before.
  on('session.compact', () =>
    skip
      ? { skip: 'the conversation is small already' }
      : { messages: [{ role: 'user', text: 'summary', toolUses: [] }] },
  )
  on('session.usage', () => {
    usageCalls += 1
    return {
      value: {
        startedAt: 1_000,
        context: { tokens: 60_000, window: 200_000, percent: 30, breakdown: sampleBreakdown() },
        rateLimits: [],
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const callsAfterStart = usageCalls
  await $.session.compact({ trigger: 'precompute', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as never)
  expect(usageCalls).toBe(callsAfterStart + 1)
  expect(statusUpdates.at(-1)).toBe('ctx 40% (80k/200k) · Sonnet 4.6 · xhigh')

  // A vetoed compaction leaves the snapshot alone.
  skip = true
  await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as never)
  expect(usageCalls).toBe(callsAfterStart + 1)
})
