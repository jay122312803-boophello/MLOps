import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import type { EvalRun, GoldenQA, RunLiveMetrics, RunProcess, TraceSnapshot } from '../types/eval'

const api = axios.create({ baseURL: '/api' })

type RunDiagnosisDrawerProps = {
  open: boolean
  onClose: () => void
  run: EvalRun | null
  initialTab?: 'overview' | 'diagnostic'
}

export function RunDiagnosisDrawer({ open, onClose, run, initialTab = 'overview' }: RunDiagnosisDrawerProps) {
  const [liveDrawerTab, setLiveDrawerTab] = useState<'overview' | 'diagnostic'>(initialTab)
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setLiveDrawerTab(initialTab)
      setSelectedSnapshotId(null)
    }
  }, [open, initialTab])

  const processQuery = useQuery({
    queryKey: ['run-process', run?.id],
    queryFn: async () => (await api.get<RunProcess>(`/evals/runs/${run?.id}/process`)).data,
    enabled: !!run?.id && open,
    refetchInterval: 900
  })

  const metricsQuery = useQuery({
    queryKey: ['run-live-metrics', run?.id],
    queryFn: async () => (await api.get<RunLiveMetrics>(`/evals/runs/${run?.id}/live-metrics`)).data,
    enabled: !!run?.id && open,
    refetchInterval: 900
  })

  const snapshotsQuery = useQuery({
    queryKey: ['run-snapshots', run?.id],
    queryFn: async () => (await api.get<TraceSnapshot[]>(`/evals/runs/${run?.id}/snapshots`)).data,
    enabled: !!run?.id && open && liveDrawerTab === 'diagnostic',
    refetchInterval: 1200
  })

  const suiteQasQuery = useQuery({
    queryKey: ['qas', run?.suite_id],
    queryFn: async () => (await api.get<GoldenQA[]>(`/suites/${run?.suite_id}/golden_qa`)).data,
    enabled: !!run?.suite_id && open && liveDrawerTab === 'diagnostic'
  })

  const qaMap = useMemo(() => {
    const map = new Map<string, GoldenQA>()
    for (const qa of suiteQasQuery.data || []) map.set(qa.id, qa)
    return map
  }, [suiteQasQuery.data])

  const snapshots = snapshotsQuery.data || []
  const selectedSnapshot = useMemo(
    () => snapshots.find((item) => item.id === selectedSnapshotId) || snapshots[0] || null,
    [snapshots, selectedSnapshotId]
  )

  useEffect(() => {
    if (!selectedSnapshotId && snapshots.length > 0) {
      setSelectedSnapshotId(snapshots[0].id)
    }
  }, [selectedSnapshotId, snapshots])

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

  if (!open || !run) return null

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

  return createPortal(
    <div className="portal-root">
      <div className="run-drawer-mask" onClick={onClose} />
      <aside className="run-drawer open" style={liveDrawerTab === 'diagnostic' ? { width: 'min(900px, 80vw)' } : undefined}>
        <div className="run-drawer-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 800 }}>评测详情 - {run.run_id}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className={statusBadgeClass(run.status)}>{statusLabel(run.status)}</span>
                <button className="btn btn-ghost btn-sm" onClick={onClose}>
                  <i className="fa-solid fa-xmark" />
                </button>
              </div>
            </div>
            <div className="tabs" style={{ margin: 0 }}>
              <button className={`tab ${liveDrawerTab === 'overview' ? 'active' : ''}`} onClick={() => setLiveDrawerTab('overview')}>
                <i className="fa-solid fa-chart-pie" style={{ marginRight: 6 }} />
                运行大盘
              </button>
              <button className={`tab ${liveDrawerTab === 'diagnostic' ? 'active' : ''}`} onClick={() => setLiveDrawerTab('diagnostic')}>
                <i className="fa-solid fa-microscope" style={{ marginRight: 6 }} />
                诊断快照
              </button>
            </div>
          </div>
        </div>
        <div className="run-drawer-body" style={{ padding: liveDrawerTab === 'diagnostic' ? 0 : '16px 24px' }}>
          {liveDrawerTab === 'overview' ? (
            <>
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
                  {(processQuery.data?.steps?.find((step) => step.key === runningStepKey)?.logs || processQuery.data?.steps?.[0]?.logs || []).map((line, index) => (
                    <div key={index} className="terminal-line">[INFO] {line}</div>
                  ))}
                  <div className="terminal-line">[INFO] Celery Worker 正在解析图表... {metricsQuery.data?.score_progress || 0}%</div>
                </div>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', height: '100%' }}>
              <div style={{ width: '30%', borderRight: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', fontWeight: 600, color: '#334155', fontSize: 13 }}>
                  评测用例 ({snapshots.length})
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {snapshots.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedSnapshotId(item.id)}
                      style={{
                        padding: '12px 16px',
                        borderBottom: '1px solid #e2e8f0',
                        cursor: 'pointer',
                        background: selectedSnapshotId === item.id ? '#eff6ff' : 'transparent',
                        borderLeft: selectedSnapshotId === item.id ? '3px solid #3b82f6' : '3px solid transparent'
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#334155', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                        {item.query}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                        检索块: {item.retrieved_chunks?.length || 0}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ width: '70%', background: '#fff', display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: 24 }}>
                {!selectedSnapshot ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                    <i className="fa-solid fa-microscope" style={{ fontSize: 48, marginBottom: 16, opacity: 0.5 }} />
                    <div style={{ fontSize: 14 }}>请在左侧选择一道 Query 查看诊断快照</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>输入 Query</div>
                      <div style={{ fontSize: 13, color: '#0f172a', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>{selectedSnapshot.query}</div>
                    </div>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>预期答案</div>
                      <div style={{ fontSize: 13, color: '#0f172a', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>{qaMap.get(selectedSnapshot.qa_id)?.expected_answer || '暂无'}</div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>检索快照</div>
                      {(selectedSnapshot.retrieved_chunks || []).length === 0 ? (
                        <div style={{ padding: 12, border: '1px solid #e2e8f0', borderRadius: 8, color: '#94a3b8' }}>暂无检索片段</div>
                      ) : (
                        (selectedSnapshot.retrieved_chunks || []).map((chunk, idx) => (
                          <div key={idx} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 8, padding: 10, fontSize: 12, color: '#334155', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                            {chunk}
                          </div>
                        ))
                      )}
                    </div>
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>实际生成</div>
                      <div style={{ fontSize: 13, color: '#0f172a', fontFamily: 'monospace', whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>{selectedSnapshot.actual_answer || '暂无'}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>,
    document.body
  )
}
