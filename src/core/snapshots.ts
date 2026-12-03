import { activeEdges, claimsOf, evaluate } from '../domain/analysis'
import type { Basis, Item, Parameters, Snapshot } from './types'

export function createSnapshot(items: Item[], values: Parameters, scenario: string): Snapshot {
  const inputs = items.map(item => item.name + ' · ' + item.id)
  const parameters = { ...values }
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    scenario, parameters, inputs,
    result: evaluate(items, parameters),
    // 演算依据随快照保存原名，导出时再统一换成代号。
    basis: buildBasis(items, parameters),
  }
}

function buildBasis(items: Item[], parameters: Parameters): Basis {
  const start = String(parameters.start).trim()
  const finish = String(parameters.finish).trim()
  const weather = String(parameters.weather)
  const rules = activeEdges(items, parameters)
  return { start, finish, weather, rules, claims: claimsOf(start, finish, rules) }
}
