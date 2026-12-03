import { meta } from './workspace'
import { emptyAliases, ensureAliases, universe } from './aliases'
import type { State } from './types'

const key = meta.slug + ':workspace:v1'

// 读入时补齐旧数据缺少的演算依据和代号簿，旧凭证仍可查看，只是无法核验。
export function migrate(data: any): State | undefined {
  if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
  if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
  const aliases = data.aliases && data.aliases.states && data.aliases.actions
    ? { ...emptyAliases(), ...data.aliases }
    : emptyAliases()
  let state: State = {
    items: data.items,
    runs: data.runs.map((run: any) => ({
      ...run,
      basis: run.basis ?? null,
    })),
    handoffs: data.handoffs,
    role: data.role,
    aliases,
  }
  const { states, actions } = universe(state.items)
  const grown = ensureAliases(state.aliases, states, actions)
  return grown === state.aliases ? state : { ...state, aliases: grown }
}

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    return migrate(data)
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
