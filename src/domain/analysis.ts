import type { Claims, Conflict, Finding, Item, Parameters, Result, RuleEdge } from '../core/types'

type Edge = RuleEdge

function search(start: string, edges: Edge[]): Map<string, Edge | null> {
  const parents = new Map<string, Edge | null>([[start, null]])
  const outgoing = new Map<string, Edge[]>()
  for (const edge of edges) {
    const group = outgoing.get(edge.from)
    if (group) group.push(edge)
    else outgoing.set(edge.from, [edge])
  }
  const queue = [start]
  for (const state of queue) {
    for (const edge of outgoing.get(state) ?? []) {
      if (parents.has(edge.to)) continue
      parents.set(edge.to, edge)
      queue.push(edge.to)
    }
  }
  return parents
}

// 按当前试玩条件筛选转移边，保留原名以便随后匿名化。
export function activeEdges(items: Item[], p: Parameters): Edge[] {
  const weather = String(p.weather)
  return items
    .filter(item => item.values.when === '任何' || weather === '合并审阅' || item.values.when === weather)
    .map(({ id, values }) => ({
      id,
      from: String(values.from).trim(),
      to: String(values.to).trim(),
      action: String(values.action).trim(),
      when: String(values.when).trim(),
    }))
    .filter(edge => edge.from && edge.to && edge.action)
}

// 同一状态及操作下的不同后继。
export function conflictsOf(edges: Edge[]): Conflict[] {
  const alternatives = new Map<string, { from: string; action: string; destinations: Set<string> }>()
  for (const edge of edges) {
    const key = JSON.stringify([edge.from, edge.action])
    let entry = alternatives.get(key)
    if (!entry) {
      entry = { from: edge.from, action: edge.action, destinations: new Set() }
      alternatives.set(key, entry)
    }
    entry.destinations.add(edge.to)
  }
  return [...alternatives.values()]
    .filter(entry => entry.destinations.size > 1)
    .map(entry => ({ from: entry.from, action: entry.action, to: [...entry.destinations].sort() }))
}

// 复核结论：最短步数、死路状态、多义动作，全部使用原名。
export function claimsOf(start: string, finish: string, edges: Edge[]): Claims {
  const reachable = search(start, edges)
  const finishable = search(finish, edges.map(edge => ({ ...edge, from: edge.to, to: edge.from })))
  const minSteps = reachable.has(finish) ? countSteps(reachable, finish) : null
  const traps = [...reachable.keys()].filter(state => !finishable.has(state))
  return { minSteps, traps, conflicts: conflictsOf(edges) }
}

// 回溯到达终局的路径步数；终局不在可达集时返回 null。路径若在环上，沿父边回溯可能回到路径中的状态，此时停止并判为不可达。
function countSteps(parents: Map<string, Edge | null>, finish: string): number | null {
  if (!parents.has(finish)) return null
  let steps = 0
  const seen = new Set<string>([finish])
  for (let edge = parents.get(finish); edge; edge = parents.get(edge.from)) {
    steps += 1
    if (seen.has(edge.from)) return null
    seen.add(edge.from)
  }
  return steps
}

export function evaluate(items: Item[], p: Parameters): Result {
  const start = String(p.start).trim()
  const finish = String(p.finish).trim()
  const weather = String(p.weather)
  const active = activeEdges(items, p)
  const reachable = search(start, active)
  const finishable = search(finish, active.map(edge => ({ ...edge, from: edge.to, to: edge.from })))
  const steps = countSteps(reachable, finish)
  const finishes = steps !== null
  const minimumPath: Edge[] = []
  if (finishes) {
    for (let previous = reachable.get(finish); previous; previous = reachable.get(previous.from)) minimumPath.unshift(previous)
  }
  const traps = [...reachable.keys()].filter(state => !finishable.has(state))
  const unreachable = [...new Set(active.flatMap(edge => [edge.from, edge.to]))].filter(state => !reachable.has(state))
  const conflicts = conflictsOf(active)
  const findings: Finding[] = [
    ...minimumPath.map((edge, index): Finding => ({
      id: edge.id, title: edge.action, detail: `${edge.from} → ${edge.to}`, value: `第 ${index + 1} 步`, tone: 'good',
    })),
    ...traps.map((state, index): Finding => ({
      id: `trap-${index}`, title: state, detail: '从起点可进入此状态，所有可继续走的分支都不能到达终局。', value: '终局死路', tone: 'warn',
    })),
    ...conflicts.map((entry, index): Finding => ({
      id: `conflict-${index}`, title: `${entry.from} · ${entry.action}`, detail: entry.to.join(' / '), value: '后继多义', tone: 'warn',
    })),
    ...unreachable.map((state, index): Finding => ({
      id: `unreachable-${index}`, title: state, detail: '当前试玩条件下，起点不会走到该状态。', value: '未覆盖', tone: 'neutral',
    })),
  ]

  return {
    headline: finishes ? `第 ${steps} 步抵达${finish}` : `从${start}无法抵达${finish}`,
    summary: `${weather}使用 ${active.length} 条转移。先核对最短判例，再补测可进入死路、多义操作和无法从该起点触及的状态。`,
    metrics: [
      { label: '最短终局', value: finishes ? `${steps} 步` : '未抵达', detail: `${start} → ${finish}` },
      { label: '起点覆盖状态', value: String(reachable.size), detail: '包含起点，循环状态只计一次' },
      { label: '操作多义', value: String(conflicts.length), detail: '同起点及动作指向不同后继' },
    ],
    findings,
    plot: {
      title: '可达性分类', unit: '状态', variant: 'bars',
      marks: [
        { label: '可抵终局', value: reachable.size - traps.length },
        { label: '通不了终局', value: traps.length },
        { label: '起点不可及', value: unreachable.length },
      ],
    },
  }
}
