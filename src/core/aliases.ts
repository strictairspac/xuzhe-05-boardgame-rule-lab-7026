import type { Aliases, AnonBasis, AnonRule, Basis, Item } from './types'

const statePrefix = 'S-'
const actionPrefix = 'A-'

function pad(value: number) {
  return String(value).padStart(2, '0')
}

export function emptyAliases(): Aliases {
  return { states: {}, actions: {}, stateCount: 0, actionCount: 0 }
}

// 为尚未登记的原名补发代号。已有代号只增不改，因此同一原名始终得到同一代号。
export function ensureAliases(aliases: Aliases, states: string[], actions: string[]): Aliases {
  let stateCount = aliases.stateCount
  let actionCount = aliases.actionCount
  const stateMap = { ...aliases.states }
  const actionMap = { ...aliases.actions }
  let changed = false
  for (const label of states) {
    if (!label || stateMap[label]) continue
    stateCount += 1
    stateMap[label] = statePrefix + pad(stateCount)
    changed = true
  }
  for (const label of actions) {
    if (!label || actionMap[label]) continue
    actionCount += 1
    actionMap[label] = actionPrefix + pad(actionCount)
    changed = true
  }
  return changed ? { states: stateMap, actions: actionMap, stateCount, actionCount } : aliases
}

// 当前规则库里的全部状态与动作原名，按记录顺序收集。
export function universe(items: Item[]): { states: string[]; actions: string[] } {
  const states: string[] = []
  const actions: string[] = []
  for (const item of items) {
    for (const key of ['from', 'to'] as const) {
      const label = String(item.values[key] ?? '').trim()
      if (label) states.push(label)
    }
    const action = String(item.values.action ?? '').trim()
    if (action) actions.push(action)
  }
  return { states, actions }
}

export function basisLabels(basis: Basis): { states: string[]; actions: string[] } {
  return {
    states: [basis.start, basis.finish, ...basis.claims.traps, ...basis.rules.flatMap(rule => [rule.from, rule.to])],
    actions: basis.rules.map(rule => rule.action),
  }
}

export function missingAliases(aliases: Aliases, basis: Basis): string[] {
  const { states, actions } = basisLabels(basis)
  const missing = states.filter(label => !aliases.states[label])
  missing.push(...actions.filter(label => !aliases.actions[label]))
  return missing
}

// 凭证里只要代号；原名只进本机代号簿。万一漏登记，用不含原名的占位代号遮住，绝不让原名进入导出文件。
export function anonymizeBasis(basis: Basis, aliases: Aliases): AnonBasis {
  const state = (label: string) => aliases.states[label] ?? 'S-未登记'
  const action = (label: string) => aliases.actions[label] ?? 'A-未登记'
  const rules: AnonRule[] = basis.rules.map(rule => ({ action: action(rule.action), from: state(rule.from), to: state(rule.to), when: rule.when }))
  return {
    start: state(basis.start),
    finish: state(basis.finish),
    weather: basis.weather,
    states: [...new Set([basis.start, basis.finish, ...basis.rules.flatMap(rule => [rule.from, rule.to]), ...basis.claims.traps])].map(state),
    actions: [...new Set(basis.rules.map(rule => rule.action))].map(action),
    rules,
    claims: {
      minSteps: basis.claims.minSteps,
      traps: basis.claims.traps.map(state),
      conflicts: basis.claims.conflicts.map(entry => ({ from: state(entry.from), action: action(entry.action), to: entry.to.map(state) })),
    },
  }
}
