import type { AnonBasis, AnonRule, Claims, Conflict, Credential, Snapshot, Verification } from './types'

// 收件方按凭证自带的规则复算，再核对最短步数、死路和多义动作。
function outgoing(edges: AnonRule[]): Map<string, AnonRule[]> {
  const group = new Map<string, AnonRule[]>()
  for (const edge of edges) {
    const list = group.get(edge.from)
    if (list) list.push(edge)
    else group.set(edge.from, [edge])
  }
  return group
}

// 广度优先，记录每个状态的父状态；起点父为空串。
function parents(start: string, edges: AnonRule[]): Map<string, string> {
  const graph = outgoing(edges)
  const seen = new Map<string, string>([[start, '']])
  const queue = [start]
  for (const state of queue) {
    for (const edge of graph.get(state) ?? []) {
      if (seen.has(edge.to)) continue
      seen.set(edge.to, state)
      queue.push(edge.to)
    }
  }
  return seen
}

function stepsTo(seen: Map<string, string>, finish: string): number | null {
  if (!seen.has(finish)) return null
  let steps = 0
  const visited = new Set<string>([finish])
  for (let pred = seen.get(finish); pred; pred = seen.get(pred)) {
    steps += 1
    if (visited.has(pred)) return null
    visited.add(pred)
  }
  return steps
}

function ruleEdges(basis: AnonBasis): AnonRule[] {
  return (basis.rules ?? []).filter((rule): rule is AnonRule =>
    Boolean(rule) && typeof rule.from === 'string' && typeof rule.to === 'string' && typeof rule.action === 'string')
}

function recompute(basis: AnonBasis): Claims {
  const edges = ruleEdges(basis)
  const reachable = parents(basis.start, edges)
  const finishable = parents(basis.finish, edges.map(edge => ({ ...edge, from: edge.to, to: edge.from })))
  const conflicts: Conflict[] = []
  const grouped = new Map<string, { from: string; action: string; to: Set<string> }>()
  for (const rule of edges) {
    const key = JSON.stringify([rule.from, rule.action])
    let entry = grouped.get(key)
    if (!entry) {
      entry = { from: rule.from, action: rule.action, to: new Set() }
      grouped.set(key, entry)
    }
    entry.to.add(rule.to)
  }
  for (const entry of grouped.values()) {
    if (entry.to.size > 1) conflicts.push({ from: entry.from, action: entry.action, to: [...entry.to].sort() })
  }
  return {
    minSteps: stepsTo(reachable, basis.finish),
    traps: [...reachable.keys()].filter(state => !finishable.has(state)),
    conflicts,
  }
}

function sameSet(left: string[], right: string[]) {
  return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())
}

function sameConflicts(left: Conflict[], right: Conflict[]) {
  const format = (list: Conflict[]) => [...list]
    .map(entry => JSON.stringify([entry.from, entry.action, [...entry.to].sort()]))
    .sort()
  return JSON.stringify(format(left)) === JSON.stringify(format(right))
}

function shapeProblem(basis: unknown): string | null {
  if (!basis || typeof basis !== 'object') return '凭证缺少演算依据，无法核验。'
  const value = basis as Partial<AnonBasis>
  if (typeof value.start !== 'string' || typeof value.finish !== 'string') return '演算依据缺少起点或终局。'
  if (!Array.isArray(value.rules)) return '演算依据缺少转移规则。'
  for (const rule of value.rules) {
    if (!rule || !['action', 'from', 'to'].every(key => typeof (rule as any)[key] === 'string')) return '转移规则字段不完整。'
  }
  for (const code of [value.start, value.finish, ...value.rules.flatMap(rule => [rule.from, rule.to]), ...((value.claims as Claims | undefined)?.traps ?? [])]) {
    if (typeof code !== 'string' || !code.startsWith('S-')) return '凭证含有未按规定匿名的状态名称，拒收。'
  }
  for (const rule of value.rules) {
    if (!rule.action.startsWith('A-')) return '凭证含有未按规定匿名的动作名称，拒收。'
  }
  const claims = value.claims as Partial<Claims> | undefined
  if (!claims || typeof claims !== 'object') return '演算依据缺少复核结论。'
  if (!Object.prototype.hasOwnProperty.call(claims, 'minSteps') || (claims.minSteps !== null && typeof claims.minSteps !== 'number')) return '复核结论缺少最短步数。'
  if (!Array.isArray(claims.traps)) return '复核结论缺少死路列表。'
  if (!Array.isArray(claims.conflicts)) return '复核结论缺少多义动作列表。'
  for (const entry of claims.conflicts) {
    if (!entry || typeof entry.action !== 'string' || !entry.action.startsWith('A-') || !Array.isArray(entry.to)) return '多义动作的代号格式不对。'
    if (!entry.to.every(code => typeof code === 'string' && code.startsWith('S-'))) return '多义动作含未匿名状态。'
  }
  return null
}

function checkBasis(basis: AnonBasis, source: Partial<Credential>): { problems: string[]; notes: string[]; recomputed: Claims } {
  const problems: string[] = []
  const notes: string[] = []
  if (source.compatible === false) problems.push('凭证的规则与本工作区当前版本不兼容，拒收。')
  const edges = ruleEdges(basis)
  if (edges.some(rule => rule.action.includes('未登记')) || (basis.actions ?? []).some(code => String(code).includes('未登记'))) {
    notes.push('凭证含有未登记的动作代号，无法核对。')
  }
  if (edges.some(rule => rule.from.includes('未登记') || rule.to.includes('未登记'))) {
    notes.push('转移规则含有未登记的状态代号，无法核对。')
  }
  const claims = basis.claims as Claims
  const recomputed = recompute(basis)
  if (claims.minSteps === null && recomputed.minSteps === null) {
    // 双方一致认为到不了终局；这本身是可交付的结论，只是没有给出最小步数。
    notes.push('凭证与复算一致：终局不可达，未给出最短步数。')
  } else if (claims.minSteps === null) {
    problems.push('凭证记载未能抵达终局，但复算可达 ' + recomputed.minSteps + ' 步，对不上。')
  } else if (recomputed.minSteps === null) {
    problems.push('按随附规则复算无法抵达终局，与凭证不符。')
  } else if (recomputed.minSteps !== claims.minSteps) {
    problems.push('复算最短步数为 ' + recomputed.minSteps + '，凭证记载 ' + claims.minSteps + '，对不上。')
  }
  if (!sameSet(recomputed.traps, claims.traps)) problems.push('死路集合与复算结果对不上。')
  if (!sameConflicts(recomputed.conflicts, claims.conflicts)) problems.push('多义动作与复算结果对不上。')
  return { problems, notes, recomputed }
}

// 旧凭证（原样导出 { workspace, run, handoff }）只作查看，标为无法核验。
function legacySnapshot(data: any): Snapshot | null {
  if (!data || typeof data !== 'object') return null
  const run = data.run
  const result = run?.result ?? data.result
  if (!result || typeof result !== 'object' || !Array.isArray(result.metrics)) return null
  return {
    id: String(run?.id ?? data.id ?? ''),
    at: String(run?.at ?? data.at ?? ''),
    scenario: String(run?.scenario ?? data.scenario ?? ''),
    parameters: {},
    inputs: [],
    result: { headline: String(result.headline ?? ''), summary: '', metrics: result.metrics, findings: [], plot: { title: '', unit: '', marks: [], variant: 'bars' } },
  }
}

export function verifyCredential(credential: unknown): Verification {
  const value = credential as Partial<Credential> | null
  if (!value || typeof value !== 'object' || value.credential !== 'anonymous-handoff') {
    const snapshot = legacySnapshot(value)
    if (snapshot) {
      return {
        status: 'unverifiable',
        problems: [],
        notes: ['这份旧凭证没有随附演算依据，无法复算，仅供查看。'],
        recomputed: null,
        legacy: {
          workspace: String((value as any).workspace ?? (value as any).run?.workspace ?? ''),
          scenario: snapshot.scenario,
          issuedAt: snapshot.at,
          headline: snapshot.result.headline,
          metrics: snapshot.result.metrics.map(metric => ({ label: String(metric.label ?? ''), value: String(metric.value ?? '') })),
          note: String((value as any).handoff?.note ?? ''),
        },
      }
    }
    return { status: 'rejected', problems: ['这不是本工作区签发凭证的格式，拒收。'], notes: [], recomputed: null }
  }
  if (value.verifiable === false || value.basis == null) {
    return { status: 'unverifiable', problems: [], notes: ['凭证没有随附演算依据，无法核验。'], recomputed: null }
  }
  const problem = shapeProblem(value.basis)
  if (problem) return { status: 'rejected', problems: [problem], notes: [], recomputed: null }

  const { problems, notes, recomputed } = checkBasis(value.basis as AnonBasis, value)
  return problems.length
    ? { status: 'rejected', problems, notes, recomputed }
    : { status: 'verified', problems: [], notes, recomputed }
}
