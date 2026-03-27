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

function formatRelativeTime(value?: string | null) {
  if (!value) return '-'
  const date = new Date(value)
  const target = date.getTime()
  if (Number.isNaN(target)) return value
  const diffSec = Math.floor((Date.now() - target) / 1000)
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} mins ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} hours ago`
  const diffDay = Math.floor(diffHour / 24)
  return `${diffDay} days ago`
}

export function SchedulingCenter({
  suites,
  targets,
  runs,
  runEval,
  selectedSuiteId,
  selectedTargetId,
  onSelectedSuiteIdChange,
  onSelectedTargetIdChange,
  onOpenTraceRun
}: SchedulingCenterProps) {
  const [versionText, setVersionText] = useState('phase1-mock')
  const [searchText, setSearchText] = useState('')
  const [copiedRunId, setCopiedRunId] = useState('')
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

  return (
    <div className="panel-canvas">
      <div className="panel-frame scheduling-plain-frame">
        <div className="scheduling-inline-toolbar">
          <UiSelect
            value={selectedSuiteId}
            onChange={onSelectedSuiteIdChange}
            placeholder="选择 Suite"
            className="scheduling-inline-input"
            options={[
              ...suites.map((suite) => ({ value: suite.id, label: suite.name }))
            ]}
          />
          <UiSelect
            value={selectedTargetId}
            onChange={onSelectedTargetIdChange}
            placeholder="选择 Target"
            className="scheduling-inline-input"
            options={[
              ...targets.map((target) => ({ value: target.id, label: target.name }))
            ]}
          />
          <input className="form-input scheduling-inline-input" value={versionText} onChange={(e) => setVersionText(e.target.value)} placeholder="参数: phase1-mock" />
          <button
            className="btn scheduling-launch-btn"
            disabled={!selectedSuiteId || !selectedTargetId || runEval.isPending}
            onClick={() =>
              runEval.mutate(
                { suite_id: selectedSuiteId, target_id: selectedTargetId, target_system_version: versionText },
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
                  }
                }
              )
            }
          >
            <i className="fa-solid fa-rocket" />
            发起评测
          </button>
        </div>
        <div className="scheduling-divider" />

        <div className="scheduling-main-table">
          <div className="scheduling-search-row">
            <div className="scheduling-search-box">
              <i className="fa-solid fa-magnifying-glass" />
              <input
                className="search-input"
                style={{ border: 0, outline: 'none', width: '100%', background: 'transparent' }}
                placeholder="搜索 Run ID / 状态..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
          </div>
          <div className="table-scroll">
            <table className="history-dense-table scheduling-dense-table">
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '8px 6px' }}>Run ID</th>
                  <th style={{ textAlign: 'left', padding: '8px 6px' }}>状态</th>
                  <th style={{ textAlign: 'left', padding: '8px 6px' }}>耗时</th>
                  <th style={{ textAlign: 'left', padding: '8px 6px' }}>开始时间</th>
                  <th style={{ textAlign: 'left', padding: '8px 6px' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredRuns.map((run) => (
                  <tr key={run.id}>
                    <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }} className="monitor-cell-mono">
                      <span className="run-id-text">{run.run_id}</span>
                      <button
                        className="copy-run-btn"
                        onClick={async () => {
                          await navigator.clipboard.writeText(run.run_id)
                          setCopiedRunId(run.id)
                          setTimeout(() => setCopiedRunId(''), 1200)
                        }}
                      >
                        {copiedRunId === run.id ? '已复制' : '复制'}
                      </button>
                    </td>
                    <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>
                      <span className={statusBadgeClass(run.status)}>
                        <span className="status-pill-dot" />
                        {statusLabel(run.status)}
                      </span>
                    </td>
                    <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>
                      <span className={getDurationValue(run) !== null && getDurationValue(run)! > 300 ? 'duration-warn' : ''}>
                        {getDurationText(run)}
                        {getDurationValue(run) !== null && getDurationValue(run)! > 300 ? <i className="fa-solid fa-triangle-exclamation" style={{ marginLeft: 6 }} /> : null}
                      </span>
                    </td>
                    <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>
                      <div className="monitor-cell-mono">{formatRelativeTime(run.started_at || run.created_at)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{run.started_at || run.created_at || '-'}</div>
                    </td>
                    <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>
                      <div className="row-actions">
                        <button
                          className="btn btn-outline btn-sm action-btn-primary"
                          onClick={() => {
                            setLiveRunId(run.id)
                            setShowLiveDrawer(true)
                          }}
                        >
                          <i className="fa-solid fa-microscope" />
                          展开本次评测
                        </button>
                        <button className="btn btn-ghost btn-sm action-btn-secondary" onClick={() => onOpenTraceRun(run.id)}>
                          <i className="fa-regular fa-window-restore" />
                          跳转快照日志
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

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
