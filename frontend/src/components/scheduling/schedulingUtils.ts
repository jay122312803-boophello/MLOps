import type { EvalRun } from '../../types/eval'

export function getDurationValue(run: EvalRun): number | null {
  if (!run.started_at || !run.ended_at) return null
  const start = new Date(run.started_at).getTime()
  const end = new Date(run.ended_at).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return Math.round((end - start) / 1000)
}

export function getDurationText(run: EvalRun) {
  const value = getDurationValue(run)
  if (value === null) return '-'
  const minutes = Math.floor(value / 60)
  const seconds = value % 60
  if (minutes === 0) return `${seconds}s`
  return `${minutes}m ${seconds}s`
}

function getRunResultType(run: EvalRun): 'perfect' | 'hallucination' | 'no_recall' {
  if (run.status === 'FAILED') return 'hallucination'
  if (run.status === 'RUNNING' || run.status === 'PENDING') return 'no_recall'
  const duration = getDurationValue(run)
  if (duration !== null && duration > 300) return 'no_recall'
  return 'perfect'
}

export function formatTriggerTime(value?: string | null) {
  if (!value) return '--/-- --:--'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '--/-- --:--'
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${mm}/${dd} ${hh}:${min}`
}

export function getRunResultMetrics(run: EvalRun) {
  const type = getRunResultType(run)
  if (type === 'perfect') return { perfect: 72, hallucination: 16, noRecall: 12 }
  if (type === 'hallucination') return { perfect: 31, hallucination: 49, noRecall: 20 }
  if (run.status === 'PENDING') return { perfect: 0, hallucination: 0, noRecall: 0 }
  return { perfect: 18, hallucination: 13, noRecall: 9 }
}

export function statusLabel(status: string) {
  if (status === 'COMPLETED') return 'Success'
  if (status === 'RUNNING') return 'Running'
  if (status === 'FAILED') return 'Failed'
  return 'Pending'
}

export function statusIconClass(status: string) {
  if (status === 'COMPLETED') return 'run-status-icon success fa-solid fa-circle-check'
  if (status === 'RUNNING') return 'run-status-icon running fa-solid fa-spinner fa-spin'
  if (status === 'FAILED') return 'run-status-icon failed fa-solid fa-circle-xmark'
  return 'run-status-icon pending fa-regular fa-circle'
}
