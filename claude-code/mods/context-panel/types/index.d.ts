export type ContextCategoryEntry = {
  id?: string
  name: string
  tokens: number
  color: string
  isDeferred: boolean
  kind: 'used' | 'free' | 'buffer' | 'deferred'
}

export type ContextMemoryEntry = {
  path: string
  type: string
  tokens: number
}

export type ContextMcpToolEntry = {
  name: string
  serverName: string
  tokens: number
  isLoaded: boolean
}

export type ContextDeferredToolEntry = {
  name: string
  tokens: number
  isLoaded: boolean
}

export type ContextAgentEntry = {
  agentType: string
  source: string
  tokens: number
}

export type ContextNamedEntry = {
  name: string
  tokens: number
}

export type ContextMessageParts = {
  toolCallTokens: number
  toolResultTokens: number
  attachmentTokens: number
  assistantMessageTokens: number
  userMessageTokens: number
  redirectedContextTokens: number
  unattributedTokens: number
}

export type ContextBreakdownData = {
  categories: ContextCategoryEntry[]
  totalTokens: number
  rawMaxTokens: number
  percentage: number
  model: string
  modelLabel?: string
  memoryFiles: ContextMemoryEntry[]
  mcpTools: ContextMcpToolEntry[]
  agents: ContextAgentEntry[]
  skills?: {
    totalSkills: number
    includedSkills: number
    tokens: number
    skillFrontmatter: { name: string; tokens: number }[]
  }
  autoCompactThreshold?: number
  isAutoCompactEnabled: boolean
  systemTools?: ContextNamedEntry[]
  systemPromptSections?: ContextNamedEntry[]
  deferredBuiltinTools?: ContextDeferredToolEntry[]
  messageBreakdown?: ContextMessageParts
}

export type ContextSnapshot = {
  tokens?: number
  window: number
  percent?: number
  model?: string
  effort?: string
  breakdown?: ContextBreakdownData
  breakdownDetail?: 'summary' | 'full'
  costUsd?: number
  promptCache?: {
    isWarm: boolean
    ttl: '5m' | '1h'
  }
  updatedAt: number
  isRefreshing: boolean
  error?: string
}

export type ContextViewState = {
  expanded: string[]
}

declare module 'claude-code' {
  interface PluginState {
    'context-panel': {
      snapshot: Shaped<ContextSnapshot | null>
      view: Shaped<ContextViewState>
    }
  }
}
