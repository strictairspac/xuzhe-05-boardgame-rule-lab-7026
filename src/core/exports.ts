import { anonymizeBasis } from './aliases'
import type { Aliases, Credential, Handoff, Snapshot } from './types'
import { meta } from './workspace'

// 凭证只含代号与演算依据；交接说明不进凭证。
export function buildCredential(run: Snapshot, handoff: Handoff | undefined, aliases: Aliases): Credential {
  return {
    credential: 'anonymous-handoff',
    version: 1,
    workspace: meta.title,
    issuedAt: handoff?.at ?? run.at,
    scenario: run.scenario,
    compatible: true,
    verifiable: Boolean(run.basis),
    basis: run.basis ? anonymizeBasis(run.basis, aliases) : null,
  }
}

export function credentialFileName(run: Snapshot) {
  return meta.slug + '-' + run.id.slice(0, 8) + '.json'
}

export function exportCredential(run: Snapshot, handoff: Handoff | undefined, aliases: Aliases) {
  const credential = buildCredential(run, handoff, aliases)
  const text = JSON.stringify(credential, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), { href: url, download: credentialFileName(run) })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
