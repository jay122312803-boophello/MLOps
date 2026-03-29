import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'
import type { EvalRun, RunLiveMetrics, RunProcess } from '../types/eval'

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
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', fontWeight: 600, color: '#334155', fontSize: 13, display: 'flex', justifyContent: 'space-between' }}>
                  <span>评测用例 (100)</span>
                  <i className="fa-solid fa-filter" style={{ color: '#94a3b8', cursor: 'pointer' }} />
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {[
                    { id: '1', status: 'perfect', query: '授信额度变更后，系统如何...', score: 0.95 },
                    { id: '2', status: 'hallucination', query: '对于跨国企业，保证金计算...', score: 0.42 },
                    { id: '3', status: 'no_recall', query: '如果客户连续三次逾期还款...', score: 0.15 },
                    { id: '4', status: 'perfect', query: '如何注销已绑定的企业账户...', score: 0.88 },
                    { id: '5', status: 'perfect', query: '个人信用贷款的最高额度是...', score: 0.92 }
                  ].map((item) => (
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
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                        <i 
                          className="fa-solid fa-circle" 
                          style={{ 
                            fontSize: 8, 
                            marginTop: 6,
                            color: item.status === 'perfect' ? '#10b981' : item.status === 'hallucination' ? '#ef4444' : '#f59e0b' 
                          }} 
                        />
                        <div style={{ flex: 1, overflow: 'hidden' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#334155', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                            {item.query}
                          </div>
                          <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                            综合得分: <span style={{ fontWeight: 600, color: item.status === 'perfect' ? '#10b981' : item.status === 'hallucination' ? '#ef4444' : '#f59e0b' }}>{item.score}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ width: '70%', background: '#fff', display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: 24 }}>
                {!selectedSnapshotId ? (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                    <i className="fa-solid fa-microscope" style={{ fontSize: 48, marginBottom: 16, opacity: 0.5 }} />
                    <div style={{ fontSize: 14 }}>请在左侧选择一道 Query 查看诊断快照</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <i className="fa-solid fa-keyboard" style={{ color: '#3b82f6' }} /> 输入与基准 (Input & Ground Truth)
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
                          <div style={{ padding: '6px 12px', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', fontSize: 12, fontWeight: 600, color: '#475569' }}>User Query</div>
                          <div style={{ padding: 12, fontSize: 13, color: '#1e293b', fontFamily: 'monospace' }}>授信额度变更后，系统如何重新计算客户的保证金比例？</div>
                        </div>
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
                          <div style={{ padding: '6px 12px', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', fontSize: 12, fontWeight: 600, color: '#475569' }}>Expected Answer (标准答案)</div>
                          <div style={{ padding: 12, fontSize: 13, color: '#10b981', fontFamily: 'monospace' }}>系统将在额度变更生效后的下一个自然日凌晨，根据新的授信等级（A/B/C/D），套用《保证金阶梯费率表(2023版)》自动重算。如果等级下降，需在3个工作日内补足差额。</div>
                        </div>
                        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, overflow: 'hidden' }}>
                          <div style={{ padding: '6px 12px', background: '#dcfce7', borderBottom: '1px solid #bbf7d0', fontSize: 12, fontWeight: 600, color: '#166534', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <i className="fa-solid fa-quote-left" /> Ground Truth Context (标准引文)
                          </div>
                          <div style={{ padding: 12, fontSize: 13, color: '#15803d', fontFamily: 'monospace', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                            【来源: 《2023企业授信与保证金管理办法》 第4页】\n第三条 保证金比例的动态调整机制\n当客户授信额度发生变更时，系统将在额度变更生效后的下一个自然日凌晨触发重算逻辑。重算依据是新的授信等级，具体套用《保证金阶梯费率表(2023版)》（A级5%，B级8%，C级12%，D级20%）。注：若评级下降导致保证金不足，客户须在3个工作日内补缴，否则将触发风控熔断。
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <i className="fa-solid fa-database" style={{ color: '#f59e0b' }} /> 检索快照 (Retrieved Contexts)
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ background: '#1e1e1e', borderRadius: 8, overflow: 'hidden' }}>
                          <div style={{ padding: '6px 12px', background: '#2d2d2d', borderBottom: '1px solid #404040', fontSize: 12, color: '#a3a3a3', display: 'flex', justifyContent: 'space-between' }}>
                            <span>Chunk 1</span>
                            <span>Score: 0.892</span>
                          </div>
                          <div style={{ padding: 12, fontSize: 13, color: '#d4d4d4', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                            第三条 保证金比例的动态调整机制\n当客户授信额度发生变更时，系统将在额度变更生效后的下一个自然日凌晨触发重算逻辑...
                          </div>
                        </div>
                        <div style={{ background: '#1e1e1e', borderRadius: 8, overflow: 'hidden' }}>
                          <div style={{ padding: '6px 12px', background: '#2d2d2d', borderBottom: '1px solid #404040', fontSize: 12, color: '#a3a3a3', display: 'flex', justifyContent: 'space-between' }}>
                            <span>Chunk 2</span>
                            <span>Score: 0.751</span>
                          </div>
                          <div style={{ padding: 12, fontSize: 13, color: '#d4d4d4', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                            附录：保证金阶梯费率表\n等级A：5%\n等级B：8%\n等级C：12%\n等级D：20%\n注：若评级下降导致保证金不足，客户须在3个工作日内补缴。
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <i className="fa-solid fa-robot" style={{ color: '#8b5cf6' }} /> 实际生成 (Actual Output)
                      </div>
                      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
                        <div style={{ padding: '6px 12px', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', fontSize: 12, fontWeight: 600, color: '#475569' }}>LLM Answer</div>
                        <div style={{ padding: 12, fontSize: 13, color: '#1e293b', fontFamily: 'monospace', lineHeight: 1.6 }}>
                          根据检索到的知识，授信额度变更后，系统会在变更生效的下一个自然日凌晨触发重算。重算依据是新的授信等级对应的保证金费率（A级5%，B级8%，C级12%，D级20%）。如果因为等级下降导致保证金不足，客户需要在3个工作日内补缴差额。
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <i className="fa-solid fa-chart-bar" style={{ color: '#10b981' }} /> 单题得分 (Query Metrics)
                      </div>
                      <div style={{ display: 'flex', gap: 12 }}>
                        <div style={{ flex: 1, padding: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                          <div style={{ fontSize: 12, color: '#166534', fontWeight: 600 }}>Context Recall</div>
                          <div style={{ fontSize: 20, fontWeight: 800, color: '#15803d', marginTop: 4 }}>0.98</div>
                        </div>
                        <div style={{ flex: 1, padding: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                          <div style={{ fontSize: 12, color: '#166534', fontWeight: 600 }}>Context Precision</div>
                          <div style={{ fontSize: 20, fontWeight: 800, color: '#15803d', marginTop: 4 }}>0.95</div>
                        </div>
                        <div style={{ flex: 1, padding: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                          <div style={{ fontSize: 12, color: '#166534', fontWeight: 600 }}>Faithfulness</div>
                          <div style={{ fontSize: 20, fontWeight: 800, color: '#15803d', marginTop: 4 }}>1.00</div>
                        </div>
                        <div style={{ flex: 1, padding: 12, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                          <div style={{ fontSize: 12, color: '#991b1b', fontWeight: 600 }}>Answer Similarity</div>
                          <div style={{ fontSize: 20, fontWeight: 800, color: '#b91c1c', marginTop: 4 }}>0.68</div>
                        </div>
                      </div>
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
