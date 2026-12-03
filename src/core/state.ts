import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { ensureAliases, missingAliases, universe } from './aliases'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, Role, State } from './types'

export function createWorkspace() {
  const initial: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator', aliases: { states: {}, actions: {}, stateCount: 0, actionCount: 0 } }
  // 新站点首次装载样例时，先把全部原名登记进代号簿，之后只增不改。
  const seeded = universe(initial.items)
  const withAliases: State = { ...initial, aliases: ensureAliases(initial.aliases, seeded.states, seeded.actions) }
  if (withAliases.aliases !== initial.aliases) writeState(withAliases)
  let current: State = withAliases
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      // 新增或改名后出现的状态与动作，同样登记代号，保证后续导出不泄漏原名。
      const aliases = ensureAliases(current.aliases, [String(item.values.from ?? ''), String(item.values.to ?? '')], [String(item.values.action ?? '')])
      if (!item.id) return commit({ ...current, aliases, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, aliases, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const run = current.runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      if (!run.basis) return '这份演算缺少复核依据，无法签发。请回到试玩判例重新演算。'
      if (missingAliases(current.aliases, run.basis).length) return '演算涉及未登记代号的名称，请先在规则索引补录后再重试。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
