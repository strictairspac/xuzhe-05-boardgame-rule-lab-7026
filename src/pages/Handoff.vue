<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportCredential } from '../core/exports'
import { verifyCredential } from '../core/verify'
import { meta, rowTime } from '../core/workspace'
import type { Verification } from '../core/types'
import { useWorkspace, workspace } from '../store'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const selected = ref('')
const note = ref('')
const error = ref('')
const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed(() => app.state.handoffs.find(item => item.runId === run.value?.id))

const received = ref('')
const checked = ref<Verification>()
const fileError = ref('')

const statusText: Record<Verification['status'], string> = { verified: '核验通过', rejected: '拒收', unverifiable: '无法核验' }
const statusTone: Record<Verification['status'], 'good' | 'warn' | 'neutral'> = { verified: 'good', rejected: 'warn', unverifiable: 'neutral' }

function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
}
function pick(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => { received.value = String(reader.result ?? ''); fileError.value = '' }
  reader.onerror = () => { fileError.value = '文件读取失败。' }
  reader.readAsText(file)
}
function verify() {
  fileError.value = ''
  try {
    checked.value = verifyCredential(JSON.parse(received.value))
  } catch {
    checked.value = { status: 'rejected', problems: ['文件不是有效的 JSON，拒收。'], notes: [], recomputed: null }
  }
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="检查输入快照和演算结论，签发并导出匿名凭证。" />
    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <strong>{{ row.scenario }}</strong><small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
          </button>
        </div></section>
        <section class="panel">
          <div class="actions"><h2>交接凭证</h2><StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill></div>
          <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }} · 交接说明仅存本站，不进导出的凭证</small></p>
          <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
          <div class="actions action-row">
            <AppButton v-if="!signed" primary :disabled="app.state.role !== 'reviewer'" @click="error = workspace.sign(run.id, note)">{{ meta.handoff }}</AppButton>
            <AppButton :disabled="!signed || app.state.role === 'reader'" @click="exportCredential(run, signed, app.state.aliases)">导出匿名凭证</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-if="!signed && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
          <p v-if="signed" class="field-note">导出内容只含状态代号、动作代号和演算依据，不含原名与交接说明。</p>
        </section>

        <section class="panel">
          <h2>收件方核验</h2>
          <p>导入凭证后先按随附规则复算，再核对最短步数、死路和多义动作，对不上就拒收。</p>
          <label class="field"><span>凭证文件</span><input type="file" accept="application/json,.json" @change="pick" /></label>
          <label class="field"><span>或粘贴凭证 JSON</span><textarea v-model="received" rows="5" /></label>
          <div class="actions action-row">
            <AppButton primary :disabled="!received.trim()" @click="verify">核验凭证</AppButton>
          </div>
          <p v-if="fileError" class="feedback" role="alert">{{ fileError }}</p>
          <div v-if="checked" class="verify-result" :data-testid="'verify-' + checked.status">
            <div class="actions"><StatusPill :tone="statusTone[checked.status]">{{ statusText[checked.status] }}</StatusPill></div>
            <ul v-if="checked.problems.length" class="verify-problems"><li v-for="problem in checked.problems" :key="problem">{{ problem }}</li></ul>
            <ul v-if="checked.notes.length" class="verify-notes"><li v-for="item in checked.notes" :key="item">{{ item }}</li></ul>
            <div v-if="checked.recomputed" class="metrics recomputed">
              <div class="metric"><dt>复算最短步数</dt><dd><strong>{{ checked.recomputed.minSteps ?? '未抵达' }}</strong><small>按随附规则广度优先</small></dd></div>
              <div class="metric"><dt>复算死路</dt><dd><strong>{{ checked.recomputed.traps.length }}</strong><small>{{ checked.recomputed.traps.join('、') || '无' }}</small></dd></div>
              <div class="metric"><dt>复算多义动作</dt><dd><strong>{{ checked.recomputed.conflicts.length }}</strong><small>{{ checked.recomputed.conflicts.map(item => item.action).join('、') || '无' }}</small></dd></div>
            </div>
            <div v-if="checked.legacy" class="legacy-note">
              <p><strong>{{ checked.legacy.headline }}</strong></p>
              <p>{{ checked.legacy.scenario }} · {{ checked.legacy.issuedAt }}</p>
              <p v-for="metric in checked.legacy.metrics" :key="metric.label">{{ metric.label }}：{{ metric.value }}</p>
              <p v-if="checked.legacy.note">交接说明：{{ checked.legacy.note }}</p>
            </div>
          </div>
        </section>
      </div>
      <ResultPanel :result="run.result" />
    </div>
    <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
  </main>
</template>
