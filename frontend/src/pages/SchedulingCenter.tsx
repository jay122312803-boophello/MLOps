import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import type { UseMutationResult } from '@tanstack/react-query'
import type { EvalRun, TargetConfig, TestSuite } from '../types/eval'
import type { RunLiveMetrics, RunProcess } from '../types/eval'
import { createPortal } from 'react-dom'
import { UiSelect } from '../components/UiSelect'

type SchedulingCenterProps = {
  suites: TestSuite[]
  targets: TargetConfig[]
  runs: EvalRun[]
  runEval: UseMutationResult<{ run_id: string; task_id: string }, Error, { suite_id: string; target_id: string; target_system_version?: string }, unknown>
  deleteRun: UseMutationResult<{ ok: boolean }, Error, { run_id: string }, unknown>
  selectedSuiteId: string
  selectedTargetId: string
  onSelectedSuiteIdChange: (value: string) => void
  onSelectedTargetIdChange: (value: string) => void
  onOpenTraceRun: (runId: string) => void
}

const api = axios.create({ baseURL: '/api' })

function getDurationValue(run: EvalRun): number | null {
  if (!run.started_at || !run.ended_at) return null
  const start = new Date(run.started_at).getTime()
  const end = new Date(run.ended_at).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return Math.round((end - start) / 1000)
}

function getDurationText(run: EvalRun) {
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

function formatTriggerTime(value?: string | null) {
  if (!value) return '--/-- --:--'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '--/-- --:--'
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${mm}/${dd} ${hh}:${min}`
}

function getRunResultMetrics(run: EvalRun) {
  const type = getRunResultType(run)
  if (type === 'perfect') {
    return { perfect: 72, hallucination: 16, noRecall: 12 }
  }
  if (type === 'hallucination') {
    return { perfect: 31, hallucination: 49, noRecall: 20 }
  }
  if (run.status === 'PENDING') {
    return { perfect: 0, hallucination: 0, noRecall: 0 }
  }
  return { perfect: 18, hallucination: 13, noRecall: 9 }
}

export function SchedulingCenter({
  suites,
  targets,
  runs,
  runEval,
  deleteRun,
  selectedSuiteId,
  selectedTargetId,
  onSelectedSuiteIdChange,
  onSelectedTargetIdChange,
  onOpenTraceRun
}: SchedulingCenterProps) {
  const [versionText, setVersionText] = useState('phase1-mock')
  const [searchText, setSearchText] = useState('')
  const [runsPage, setRunsPage] = useState(1)
  const [showLaunchModal, setShowLaunchModal] = useState(false)
  const [draftSuiteId, setDraftSuiteId] = useState('')
  const [draftTargetId, setDraftTargetId] = useState('')
  const [draftVersion, setDraftVersion] = useState('phase1-mock')
  const [liveRunId, setLiveRunId] = useState('')
  const [showLiveDrawer, setShowLiveDrawer] = useState(false)
  const [optimisticRun, setOptimisticRun] = useState<{ id: string; run_id: string; status: string; created_at: string } | null>(null)

  const allRuns = useMemo(() => {
    if (!optimisticRun) return runs
    const exists = runs.some((item) => item.id === optimisticRun.id)
    if (exists) return runs
    return [
      {
        id: optimisticRun.id,
        run_id: optimisticRun.run_id,
        suite_id: '',
        target_id: '',
        status: optimisticRun.status,
        created_at: optimisticRun.created_at,
        started_at: optimisticRun.created_at,
        ended_at: null
      } as EvalRun,
      ...runs
    ]
  }, [runs, optimisticRun])

  const filteredRuns = useMemo(() => {
    const keyword = searchText.trim().toLowerCase()
    if (!keyword) return allRuns
    return allRuns.filter((run) => {
      const runId = run.run_id?.toLowerCase() || ''
      const status = run.status?.toLowerCase() || ''
      return runId.includes(keyword) || status.includes(keyword)
    })
  }, [allRuns, searchText])
  const runsPageSize = 10
  const runsTotal = filteredRuns.length
  const runsTotalPages = Math.max(1, Math.ceil(runsTotal / runsPageSize))
  const pagedRuns = useMemo(() => {
    const start = (runsPage - 1) * runsPageSize
    return filteredRuns.slice(start, start + runsPageSize)
  }, [filteredRuns, runsPage])
  const suiteNameMap = useMemo(() => {
    return Object.fromEntries(suites.map((item) => [item.id, item.name]))
  }, [suites])
  const targetNameMap = useMemo(() => {
    return Object.fromEntries(targets.map((item) => [item.id, item.name]))
  }, [targets])

  const statusBadgeClass = (status: string) => {
    if (status === 'COMPLETED') return 'status-badge success'
    if (status === 'RUNNING') return 'status-badge running'
    if (status === 'FAILED') return 'status-badge failed'
    return 'status-badge pending'
  }
  const statusLabel = (status: string) => {
    if (status === 'COMPLETED') return 'Success'
    if (status === 'RUNNING') return 'Running'
    if (status === 'FAILED') return 'Failed'
    return 'Pending'
  }
  const statusIconClass = (status: string) => {
    if (status === 'COMPLETED') return 'run-status-icon success fa-solid fa-circle-check'
    if (status === 'RUNNING') return 'run-status-icon running fa-solid fa-spinner fa-spin'
    if (status === 'FAILED') return 'run-status-icon failed fa-solid fa-circle-xmark'
    return 'run-status-icon pending fa-regular fa-circle'
  }

  const latestRun = runs[0]
  const activeRun = useMemo(
    () => allRuns.find((item) => item.id === liveRunId) || null,
    [allRuns, liveRunId]
  )

  useEffect(() => {
    if (optimisticRun && runs.some((item) => item.id === optimisticRun.id)) {
      setOptimisticRun(null)
    }
  }, [runs, optimisticRun])

  useEffect(() => {
    if (!liveRunId && latestRun) {
      setLiveRunId(latestRun.id)
    }
  }, [latestRun, liveRunId])

  useEffect(() => {
    setRunsPage(1)
  }, [searchText])

  useEffect(() => {
    if (runsPage > runsTotalPages) {
      setRunsPage(runsTotalPages)
    }
  }, [runsPage, runsTotalPages])

  const processQuery = useQuery({
    queryKey: ['run-process', activeRun?.id],
    queryFn: async () => (await api.get<RunProcess>(`/evals/runs/${activeRun?.id}/process`)).data,
    enabled: !!activeRun?.id && showLiveDrawer,
    refetchInterval: 900
  })

  const metricsQuery = useQuery({
    queryKey: ['run-live-metrics', activeRun?.id],
    queryFn: async () => (await api.get<RunLiveMetrics>(`/evals/runs/${activeRun?.id}/live-metrics`)).data,
    enabled: !!activeRun?.id && showLiveDrawer,
    refetchInterval: 900
  })

  const donutData = useMemo(() => {
    const distribution = metricsQuery.data?.distribution || { success: 0, hallucination: 0, missed: 0 }
    return [
      { name: 'Perfect', value: distribution.success, color: '#10b981' },
      { name: 'Hallucination', value: distribution.hallucination, color: '#ef4444' },
      { name: 'No Recall', value: distribution.missed, color: '#f59e0b' }
    ]
  }, [metricsQuery.data])

  const runningStepKey = useMemo(
    () => processQuery.data?.steps.find((item) => item.status === 'running')?.key,
    [processQuery.data]
  )

  const openLaunchModal = () => {
    setDraftSuiteId(selectedSuiteId || suites[0]?.id || '')
    setDraftTargetId(selectedTargetId || targets[0]?.id || '')
    setDraftVersion(versionText)
    setShowLaunchModal(true)
  }

  const handleConfirmLaunch = () => {
    if (!draftSuiteId || !draftTargetId) return
    onSelectedSuiteIdChange(draftSuiteId)
    onSelectedTargetIdChange(draftTargetId)
    setVersionText(draftVersion)
    runEval.mutate(
      { suite_id: draftSuiteId, target_id: draftTargetId, target_system_version: draftVersion },
      {
        onSuccess: (data) => {
          setOptimisticRun({
            id: data.run_id,
            run_id: data.run_id,
            status: 'PENDING',
            created_at: new Date().toISOString()
          })
          setLiveRunId(data.run_id)
          setShowLiveDrawer(true)
          setShowLaunchModal(false)
        }
      }
    )
  }

  return (
    <div className="panel-canvas">
      <div className="panel-frame scheduling-plain-frame">
        <div className="scheduling-main-table">
          <div className="scheduling-search-row scheduling-table-toolbar">
            <div className="search-box asset-search-box">
              <i className="fa-solid fa-magnifying-glass" />
              <input
                className="search-input"
                style={{ border: 0, outline: 'none', width: '100%', background: 'transparent' }}
                placeholder="搜索 Run ID / 状态..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <button className="btn scheduling-launch-btn" onClick={openLaunchModal}>
              <i className="fa-solid fa-wand-magic-sparkles" />
              发起评测
            </button>
          </div>
          <div className="table-scroll">
            <table className="history-dense-table scheduling-dense-table scheduling-run-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '12px 16px', width: 60 }}>状态</th>
                  <th style={{ textAlign: 'left', padding: '12px 16px', width: '25%' }}>Run ID</th>
                  <th style={{ textAlign: 'left', padding: '12px 16px', width: '22%' }}>任务信息</th>
                  <th style={{ textAlign: 'left', padding: '12px 16px', width: '22%' }}>评测结果</th>
                  <th style={{ textAlign: 'left', padding: '12px 16px', width: '18%' }}>时间摘要</th>
                  <th style={{ textAlign: 'left', padding: '12px 16px', width: 100 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {pagedRuns.map((run) => (
                  <tr key={run.id} className="scheduling-run-row">
                    <td style={{ padding: '12px 16px' }} className="run-status-cell">
                      <span title={statusLabel(run.status)}>
                        <i className={statusIconClass(run.status)} />
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }} className="monitor-cell-mono">
                      <button className="run-id-link" onClick={() => onOpenTraceRun(run.id)}>
                        {run.run_id}
                      </button>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div className="run-task-info">
                        <div className="run-task-suite">
                          <i className="fa-regular fa-folder-open" /> {suiteNameMap[run.suite_id] || '-'}
                        </div>
                        <div className="run-task-target">
                          <i className="fa-solid fa-server" /> {targetNameMap[run.target_id] || '-'}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div className="run-metrics-badges">
                        <span className="run-metric-badge perfect" title="Perfect">P {getRunResultMetrics(run).perfect}</span>
                        <span className="run-metric-badge hallucination" title="Hallucination">H {getRunResultMetrics(run).hallucination}</span>
                        <span className="run-metric-badge no-recall" title="No Recall">N {getRunResultMetrics(run).noRecall}</span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div className="run-time-summary">
                        <div className="run-trigger-time">
                          <i className="fa-regular fa-clock" /> {formatTriggerTime(run.started_at || run.created_at)}
                        </div>
                        <div className={`run-duration-text ${getDurationValue(run) !== null && getDurationValue(run)! > 300 ? 'duration-warn' : ''}`}>
                          <i className="fa-solid fa-stopwatch" /> {getDurationText(run)}
                          {getDurationValue(run) !== null && getDurationValue(run)! > 300 ? <i className="fa-solid fa-triangle-exclamation" style={{ marginLeft: 4 }} title="耗时较长" /> : null}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                        <button
                          className="run-op-btn primary"
                          data-tooltip="诊断分析：查看该任务的流水线、分布和日志"
                          onClick={() => {
                            setLiveRunId(run.id)
                            setShowLiveDrawer(true)
                          }}
                        >
                          <i className="fa-solid fa-microscope" />
                        </button>
                        <button
                          className="run-op-btn danger"
                          data-tooltip="删除评测：移除该 Run 及关联快照"
                          onClick={() => {
                            const ok = window.confirm('确认删除该评测记录及关联快照吗？')
                            if (!ok) return
                            deleteRun.mutate(
                              { run_id: run.id },
                              {
                                onSuccess: () => {
                                  if (liveRunId === run.id) {
                                    setShowLiveDrawer(false)
                                    setLiveRunId('')
                                  }
                                }
                              }
                            )
                          }}
                        >
                          <i className="fa-solid fa-trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {Array.from({ length: Math.max(0, runsPageSize - pagedRuns.length) }).map((_, index) => (
                  <tr key={`placeholder-${index}`} className="scheduling-run-row scheduling-run-row-placeholder">
                    <td style={{ padding: '12px 16px' }} />
                    <td style={{ padding: '12px 16px' }} />
                    <td style={{ padding: '12px 16px' }} />
                    <td style={{ padding: '12px 16px' }} />
                    <td style={{ padding: '12px 16px' }} />
                    <td style={{ padding: '12px 16px' }} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel-pager">
            <span>共 {runsTotal} 条</span>
            <div className="panel-pager-right">
              <button className="btn btn-ghost btn-sm" disabled={runsPage <= 1} onClick={() => setRunsPage((v) => Math.max(1, v - 1))}>
                <i className="fa-solid fa-chevron-left" />
              </button>
              <span className="panel-page-num">{runsPage}/{runsTotalPages}</span>
              <button className="btn btn-ghost btn-sm" disabled={runsPage >= runsTotalPages} onClick={() => setRunsPage((v) => Math.min(runsTotalPages, v + 1))}>
                <i className="fa-solid fa-chevron-right" />
              </button>
            </div>
          </div>
        </div>

        {showLaunchModal ? (
          <div className="modal-overlay" onClick={() => setShowLaunchModal(false)}>
            <div className="modal launch-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <span>触发测评</span>
                <button className="btn btn-ghost btn-sm" onClick={() => setShowLaunchModal(false)}>
                  <i className="fa-solid fa-xmark" />
                </button>
              </div>
              <div className="modal-body">
                <div className="launch-modal-tip">将触发一次新的评测任务，请确认目标信息无误。</div>
                <div className="launch-modal-grid">
                  <div className="launch-modal-label">测试集</div>
                  <UiSelect
                    value={draftSuiteId}
                    onChange={setDraftSuiteId}
                    placeholder="选择测试集"
                    options={[...suites.map((suite) => ({ value: suite.id, label: suite.name }))]}
                  />
                  <div className="launch-modal-label">目标环境</div>
                  <UiSelect
                    value={draftTargetId}
                    onChange={setDraftTargetId}
                    placeholder="选择目标环境"
                    options={[...targets.map((target) => ({ value: target.id, label: target.name }))]}
                  />
                  <div className="launch-modal-label">版本参数</div>
                  <input className="form-input" value={draftVersion} onChange={(e) => setDraftVersion(e.target.value)} placeholder="phase1-mock" />
                </div>
              </div>
              <div className="modal-footer">
                <button className="btn btn-outline" onClick={() => setShowLaunchModal(false)}>取消</button>
                <button className="btn btn-primary" disabled={!draftSuiteId || !draftTargetId || runEval.isPending} onClick={handleConfirmLaunch}>
                  <i className="fa-solid fa-rocket" />
                  确认触发
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {showLiveDrawer && activeRun ? createPortal(
          <>
            <div className="run-drawer-mask" onClick={() => setShowLiveDrawer(false)} />
            <aside className="run-drawer open">
              <div className="run-drawer-header">
                <div style={{ fontWeight: 800 }}>评测详情</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={statusBadgeClass(activeRun.status)}>{activeRun.status === 'RUNNING' ? 'In Progress' : activeRun.status}</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => setShowLiveDrawer(false)}>
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>
              </div>
              <div className="run-drawer-body">
                <div className="monitor-pipeline">
                  {(processQuery.data?.steps || []).map((step) => (
                    <div key={step.key} className="monitor-step">
                      <div className={`monitor-step-node ${step.status}`}>
                        {step.status === 'done' ? '✓' : step.status === 'failed' ? '✕' : step.status === 'running' ? <i className="fa-solid fa-spinner fa-spin" /> : '·'}
                      </div>
                      <div className="monitor-step-content">
                        <div className={`monitor-step-title ${step.status}`}>{step.title}</div>
                        <div className="monitor-step-meta">{Math.round(step.duration_seconds * 10) / 10}s</div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="metrics-card" style={{ marginTop: 8 }}>
                  <div className="metrics-title">运行状态分布</div>
                  <div className="metrics-donut-wrap">
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie data={donutData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={62} outerRadius={92} paddingAngle={2}>
                          {donutData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="metrics-center-number">
                      <div className="metrics-value">{metricsQuery.data?.evaluated_queries || 0} / {metricsQuery.data?.total_queries || 0}</div>
                      <div className="metrics-label">已评测 Query</div>
                    </div>
                  </div>
                  <div className="metrics-legend">
                    {donutData.map((item) => (
                      <div key={item.name} className="metrics-legend-item">
                        <span className="metrics-dot" style={{ background: item.color }} />
                        <span>{item.name}</span>
                        <span className="metrics-legend-value">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="terminal-window" style={{ marginTop: 8 }}>
                  <div className="terminal-title">
                    <span>Live Terminal</span>
                    <span>{runningStepKey || 'idle'}</span>
                  </div>
                  <div className="terminal-body">
                    {(processQuery.data?.steps.find((step) => step.key === runningStepKey)?.logs || processQuery.data?.steps[0]?.logs || []).map((line) => (
                      <div key={line} className="terminal-line">[INFO] {line}</div>
                    ))}
                    <div className="terminal-line">[INFO] Celery Worker 正在解析图表... {metricsQuery.data?.score_progress || 0}%</div>
                  </div>
                </div>
              </div>
            </aside>
          </>,
          document.body
        ) : null}
      </div>
    </div>
  )
}
