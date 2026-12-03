export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'

// 演算依据：签发凭证时随附的规则与结论，使用原始名称保存，导出时再匿名化。
export type RuleEdge = { id: string; from: string; to: string; action: string; when: string }
export type Conflict = { from: string; action: string; to: string[] }
export type Claims = { minSteps: number | null; traps: string[]; conflicts: Conflict[] }
export type Basis = { start: string; finish: string; weather: string; rules: RuleEdge[]; claims: Claims }

export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result; basis?: Basis }
export type Handoff = { runId: string; at: string; note: string }

// 代号簿：原名只留在本机，导出凭证只使用代号。
export type Aliases = { states: Record<string, string>; actions: Record<string, string>; stateCount: number; actionCount: number }

// 导出用匿名规则：动作、起点、目标均为代号，适用条件与名称无关，保留原文。
export type AnonRule = { action: string; from: string; to: string; when: string }
export type AnonBasis = {
  start: string
  finish: string
  weather: string
  states: string[]
  actions: string[]
  rules: AnonRule[]
  claims: { minSteps: number | null; traps: string[]; conflicts: Conflict[] }
}

// 导出凭证：不含状态与动作原名，也不含交接说明。
export type Credential = {
  credential: 'anonymous-handoff'
  version: 1
  workspace: string
  issuedAt: string
  scenario: string
  compatible: boolean
  verifiable: boolean
  basis: AnonBasis | null
}

export type Verification = {
  status: 'verified' | 'rejected' | 'unverifiable'
  problems: string[]
  notes: string[]
  recomputed: { minSteps: number | null; traps: string[]; conflicts: Conflict[] } | null
  legacy?: { workspace: string; scenario: string; issuedAt: string; headline: string; metrics: { label: string; value: string }[]; note: string }
}

export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role; aliases: Aliases }
