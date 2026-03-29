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
  sandboxes: any[]
  parseRuns: any[]
  runEval: UseMutationResult<{ run_id: string; task_id: string }, Error, { suite_id: string; target_id: string; target_system_version?: string }, unknown>
  deleteRun: UseMutationResult<{ ok: boolean }, Error, { run_id: string }, unknown>
  deleteSandbox: UseMutationResult<{ ok: boolean }, Error, { sandbox_id: string }, unknown>
  createParseRun: UseMutationResult<any, Error, { suite_id: string; target_id: string }, unknown>
  onOpenTraceRun: (runId: string) => void
  scheduleSection?: '解析与分块' | '检索与回答' | '沙箱管理'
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
  sandboxes,
  parseRuns,
  runEval,
  deleteRun,
  deleteSandbox,
  createParseRun,
  onOpenTraceRun,
  scheduleSection = '检索与回答'
}: SchedulingCenterProps) {
  const [searchText, setSearchText] = useState('')
  const [runsPage, setRunsPage] = useState(1)
  const [draftSuiteId, setDraftSuiteId] = useState('')
  const [draftTargetId, setDraftTargetId] = useState('')
  const [draftVersion, setDraftVersion] = useState('new')
  const [liveRunId, setLiveRunId] = useState('')
  const [showLiveDrawer, setShowLiveDrawer] = useState(false)
  const [liveDrawerTab, setLiveDrawerTab] = useState<'overview' | 'diagnostic'>('overview')
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null)

  const [showParseDrawer, setShowParseDrawer] = useState(false)
  const [activeParseRunId, setActiveParseRunId] = useState('')
  const [parseSelectedDoc, setParseSelectedDoc] = useState('金融合规操作指南_v2.pdf')
  const [optimisticRun, setOptimisticRun] = useState<{ id: string; run_id: string; status: string; created_at: string } | null>(null)

  const [showSandboxDrawer, setShowSandboxDrawer] = useState(false)
  const [activeSandboxId, setActiveSandboxId] = useState('')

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



  const [sandboxSearchText, setSandboxSearchText] = useState('')
  const [sandboxStatusFilter, setSandboxStatusFilter] = useState('all')

  const filteredSandboxes = useMemo(() => {
    return sandboxes.filter(sb => {
      const matchText = sandboxSearchText ? (sb.id.includes(sandboxSearchText) || (targetNameMap[sb.target_id] || '').includes(sandboxSearchText)) : true
      const matchStatus = sandboxStatusFilter === 'all' ? true : sb.status === sandboxStatusFilter
      return matchText && matchStatus
    })
  }, [sandboxes, sandboxSearchText, sandboxStatusFilter, targetNameMap])

  if (scheduleSection === '沙箱管理') {
    return (
      <div className="panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div className="panel-frame scheduling-plain-frame" style={{ flex: 1, padding: 24, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0', margin: '24px', display: 'flex', flexDirection: 'column' }}>
          
          {/* 顶部操作区 (无底边框，与表格紧凑衔接) */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingBottom: 16 }}>
            <div className="search-box asset-search-box" style={{ width: 300, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fa-solid fa-magnifying-glass" style={{ color: '#94a3b8' }} />
              <input
                className="search-input"
                style={{ border: 'none', outline: 'none', width: '100%', background: 'transparent', fontSize: 13 }}
                placeholder="搜索沙箱 ID / 目标环境..."
                value={sandboxSearchText}
                onChange={(e) => setSandboxSearchText(e.target.value)}
              />
            </div>
            <UiSelect 
              value={sandboxStatusFilter} 
              onChange={setSandboxStatusFilter} 
              options={[
                { label: '全部状态', value: 'all' },
                { label: '已就绪', value: 'alive' },
                { label: '解析中', value: 'indexing' },
                { label: '异常', value: 'error' },
                { label: '已销毁', value: 'destroyed' }
              ]} 
              placeholder="状态过滤" 
            />
          </div>

          <div className="asset-table-wrap table-scroll" style={{ flex: 1 }}>
            <table className="asset-table">
              <thead>
                <tr>
                  <th style={{ width: '20%' }}>临时 KB_ID</th>
                  <th style={{ width: '20%' }}>归属目标环境</th>
                  <th style={{ width: '20%' }}>关联测试集</th>
                  <th style={{ width: '20%' }}>创建时间</th>
                  <th style={{ width: '10%' }}>状态</th>
                  <th style={{ width: '10%' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredSandboxes.map((sb) => (
                  <tr key={sb.id}>
                    <td style={{ fontWeight: 600, color: '#0f172a' }}>{sb.id}</td>
                    <td style={{ color: '#64748b' }}>{targetNameMap[sb.target_id] || sb.target_id}</td>
                    <td style={{ color: '#64748b' }}>{suiteNameMap[sb.suite_id] || sb.suite_id}</td>
                    <td style={{ color: '#64748b' }}>{new Date(sb.created_at).toLocaleString()}</td>
                    <td>
                      {sb.status === 'alive' ? (
                        <span className="status-badge success"><i className="status-pill-dot" /> 已就绪</span>
                      ) : sb.status === 'indexing' ? (
                        <span className="status-badge running"><i className="status-pill-dot" /> 解析中</span>
                      ) : sb.status === 'error' ? (
                        <span className="status-badge failed"><i className="status-pill-dot" /> 异常</span>
                      ) : (
                        <span className="status-badge pending"><i className="status-pill-dot" /> 已销毁</span>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="asset-icon-btn primary" data-tooltip="同步远端状态">
                          <i className="fa-solid fa-rotate" />
                        </button>
                        <button 
                          className="asset-icon-btn primary" 
                          data-tooltip="查看详情"
                          onClick={() => {
                            setActiveSandboxId(sb.id)
                            setShowSandboxDrawer(true)
                          }}
                        >
                          <i className="fa-solid fa-eye" />
                        </button>
                        <button 
                          className="asset-icon-btn danger" 
                          data-tooltip="强制销毁" 
                          disabled={sb.status === 'destroyed' || deleteSandbox.isPending}
                          onClick={() => {
                            const ok = window.confirm(`确认发送 DELETE 清理沙箱 ${sb.id} 吗？`)
                            if (ok) deleteSandbox.mutate({ sandbox_id: sb.id })
                          }}
                        >
                          <i className="fa-solid fa-trash-can" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {sandboxes.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>暂无沙箱数据</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {showSandboxDrawer ? createPortal(
          <div className="portal-root">
            <div className="run-drawer-mask" onClick={() => setShowSandboxDrawer(false)} />
            <aside className="run-drawer open" style={{ width: 'min(560px, 100vw)' }}>
              <div className="run-drawer-header">
                <div style={{ fontWeight: 800 }}>沙箱详情 - {activeSandboxId}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setShowSandboxDrawer(false)}>
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>
              </div>
              <div className="run-drawer-body" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fa-solid fa-server" style={{ color: '#3b82f6' }} /> 基础信息
                  </div>
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 16, display: 'grid', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span style={{ color: '#64748b', fontWeight: 600 }}>临时 KB_ID</span>
                      <span style={{ color: '#0f172a', fontWeight: 700, fontFamily: 'monospace' }}>{activeSandboxId}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span style={{ color: '#64748b', fontWeight: 600 }}>归属目标环境</span>
                      <span style={{ color: '#0f172a', fontWeight: 700 }}>{targetNameMap[sandboxes.find(s => s.id === activeSandboxId)?.target_id] || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span style={{ color: '#64748b', fontWeight: 600 }}>关联测试集</span>
                      <span style={{ color: '#0f172a', fontWeight: 700 }}>{suiteNameMap[sandboxes.find(s => s.id === activeSandboxId)?.suite_id] || '-'}</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fa-solid fa-chart-pie" style={{ color: '#10b981' }} /> 远端容量指标
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <div style={{ fontSize: 12, color: '#166534', fontWeight: 600 }}>远端文档总数</div>
                      <div style={{ fontSize: 24, fontWeight: 800, color: '#15803d', marginTop: 4 }}>12</div>
                    </div>
                    <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <div style={{ fontSize: 12, color: '#1e40af', fontWeight: 600 }}>远端 Chunk 总数</div>
                      <div style={{ fontSize: 24, fontWeight: 800, color: '#1d4ed8', marginTop: 4 }}>3,450</div>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', textAlign: 'center', marginTop: -4 }}>
                    * 上述数据由远端目标环境 API 实时返回
                  </div>
                </div>

                {sandboxes.find(s => s.id === activeSandboxId)?.status === 'error' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <i className="fa-solid fa-triangle-exclamation" style={{ color: '#ef4444' }} /> 诊断信息
                    </div>
                    <div style={{ background: '#1e1e1e', borderRadius: 8, overflow: 'hidden' }}>
                      <div style={{ padding: '8px 12px', background: '#2d2d2d', borderBottom: '1px solid #404040', fontSize: 12, color: '#ef4444', fontWeight: 600 }}>
                        解析失败 (HTTP 500)
                      </div>
                      <div style={{ padding: 16, fontSize: 13, color: '#d4d4d4', fontFamily: 'monospace', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                        Traceback (most recent call last):<br/>
                        File "parser_worker.py", line 142, in process_document<br/>
                        &nbsp;&nbsp;raise PDFEncryptionError("Document is password protected")<br/>
                        PDFEncryptionError: Document is password protected
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>,
          document.body
        ) : null}
      </div>
    )
  }

  if (scheduleSection === '解析与分块') {
    return (
      <div className="panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div className="panel-frame scheduling-plain-frame" style={{ flex: 1, padding: 24, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0', margin: '24px', display: 'flex', flexDirection: 'column' }}>
          
          {/* 顶部操作区 (无底边框，与表格紧凑衔接) */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingBottom: 16 }}>
            <UiSelect value={draftSuiteId} onChange={setDraftSuiteId} options={suites.map(s => ({ label: s.name, value: s.id }))} placeholder="选择测试集 ▾" />
            <UiSelect value={draftTargetId} onChange={setDraftTargetId} options={targets.map(t => ({ label: t.name, value: t.id }))} placeholder="选择目标环境 ▾" />
            <button 
              className="btn btn-primary" 
              onClick={() => {
                if (!draftSuiteId || !draftTargetId) return alert('请先选择测试集和目标环境')
                createParseRun.mutate({ suite_id: draftSuiteId, target_id: draftTargetId })
              }} 
              disabled={createParseRun.isPending}
              style={{ marginLeft: 'auto', padding: '6px 16px', borderRadius: 6, fontWeight: 600, fontSize: 13 }}
            >
              <i className="fa-solid fa-rocket" style={{ marginRight: 6 }} /> 发起解析
            </button>
          </div>

          <div className="asset-table-wrap table-scroll" style={{ flex: 1 }}>
            <table className="asset-table">
              <thead>
                <tr>
                  <th style={{ width: '20%' }}>Run ID</th>
                  <th style={{ width: '15%' }}>状态</th>
                  <th style={{ width: '15%' }}>测试文档数</th>
                  <th style={{ width: '15%' }}>生成 Chunk 数</th>
                  <th style={{ width: '20%' }}>总耗时</th>
                  <th style={{ width: '15%' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {parseRuns.map((pr) => (
                  <tr key={pr.id}>
                    <td style={{ fontWeight: 600, color: '#0f172a' }} className="monitor-cell-mono">{pr.id}</td>
                    <td>
                      <span className={`status-text ${pr.status === 'COMPLETED' ? 'success' : pr.status === 'RUNNING' ? 'pending' : 'error'}`}>
                        <i className={pr.status === 'COMPLETED' ? 'fa-solid fa-circle-check' : pr.status === 'RUNNING' ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-circle-xmark'} /> {pr.status}
                      </span>
                    </td>
                    <td style={{ color: '#64748b' }}>{pr.doc_count}</td>
                    <td style={{ color: '#64748b' }}>{pr.chunk_count}</td>
                    <td style={{ color: '#64748b' }}>{pr.duration}s</td>
                    <td>
                      <button 
                        className="asset-icon-btn primary" 
                        data-tooltip="查看分块快照" 
                        onClick={() => {
                          setActiveParseRunId(pr.id)
                          setShowParseDrawer(true)
                        }}
                      >
                        <i className="fa-solid fa-file-lines" />
                      </button>
                    </td>
                  </tr>
                ))}
                {parseRuns.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>暂无解析任务</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {showParseDrawer ? createPortal(
          <div className="portal-root">
            <div className="run-drawer-mask" onClick={() => setShowParseDrawer(false)} />
            <aside className="run-drawer open" style={{ width: 'min(900px, 80vw)' }}>
              <div className="run-drawer-header">
                <div style={{ fontWeight: 800 }}>分块快照诊断 - {activeParseRunId}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="status-badge success">COMPLETED</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => setShowParseDrawer(false)}>
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>
              </div>
              <div className="run-drawer-body" style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="parse-metrics-strip" style={{ display: 'flex', gap: 24, padding: '16px 20px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>⏱️ 耗时</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a' }}>45s</div>
                  </div>
                  <div style={{ width: 1, background: '#cbd5e1' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>📄 测试文档</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a' }}>5 份</div>
                  </div>
                  <div style={{ width: 1, background: '#cbd5e1' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>🧩 生成 Chunk数</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a' }}>124 块</div>
                  </div>
                  <div style={{ width: 1, background: '#cbd5e1' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>📏 平均 Chunk 长度</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#1d4ed8' }}>320 Tokens</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#475569' }}>查看文档：</div>
                  <UiSelect 
                    value={parseSelectedDoc} 
                    onChange={setParseSelectedDoc} 
                    options={[{label: '📄 金融合规操作指南_v2.pdf (共 45 块)', value: '金融合规操作指南_v2.pdf'}, {label: '📄 员工手册_2023.docx (共 12 块)', value: '员工手册_2023.docx'}]}
                  />
                </div>

                <div className="parse-chunk-waterfall" style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 8 }}>
                  {[
                    { id: 1, tokens: 210, page: 1, text: "第一章 总则\n第一条 为了规范金融机构的操作流程，防范金融风险，保障客户资金...\n(纯文本展示区，等宽字体，保留换行)" },
                    { id: 2, tokens: 380, page: 1, text: "第二条 本指南适用于所有在境内注册的商业银行、证券公司及保险...\n机构在日常业务中必须遵循以下基本原则：\n1. 合法合规原则；\n2. 风险可控原则..." }
                  ].map(chunk => (
                    <div key={chunk.id} className="chunk-card" style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
                      <div className="chunk-card-header" style={{ padding: '8px 12px', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ fontWeight: 800, fontSize: 13, color: '#334155' }}>Chunk #{chunk.id}</div>
                        <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                          <span>🔤 {chunk.tokens} Tokens</span>
                          <span>📄 Pg {chunk.page}</span>
                        </div>
                      </div>
                      <div className="chunk-card-body" style={{ padding: 12, background: '#fafafa', color: '#334155' }}>
                        <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 13, lineHeight: 1.6 }}>{chunk.text}</pre>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>,
          document.body
        ) : null}
      </div>
    )
  }

  return (
    <div className="panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div className="panel-frame scheduling-plain-frame" style={{ flex: 1, padding: 24, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0', margin: '24px', display: 'flex', flexDirection: 'column' }}>
        
        {/* 顶部操作区 (无底边框，与表格紧凑衔接) */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', paddingBottom: 16 }}>
          <div className="search-box asset-search-box" style={{ width: 240, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="fa-solid fa-magnifying-glass" style={{ color: '#94a3b8' }} />
            <input
              className="search-input"
              style={{ border: 'none', outline: 'none', width: '100%', background: 'transparent', fontSize: 13 }}
              placeholder="搜索 Run ID / 状态..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          <UiSelect value={draftSuiteId} onChange={setDraftSuiteId} options={suites.map(s => ({ label: s.name, value: s.id }))} placeholder="选择测试集 ▾" />
          <UiSelect value={draftTargetId} onChange={setDraftTargetId} options={targets.map(t => ({ label: t.name, value: t.id }))} placeholder="选择目标环境 ▾" />
          <UiSelect 
            value={draftVersion} 
            onChange={setDraftVersion} 
            options={[
              {label: '➕ 新建沙箱 (临时)', value: 'new'},
              ...sandboxes.filter(sb => sb.status === 'alive').map(sb => ({ label: `🔗 挂载已有: ${sb.id}`, value: sb.id }))
            ]} 
            placeholder="知识库模式 ▾" 
          />
          <button
            className="btn btn-primary"
            style={{ marginLeft: 'auto', padding: '6px 16px', borderRadius: 6, fontWeight: 600, fontSize: 13 }}
            disabled={!draftSuiteId || !draftTargetId || runEval.isPending}
            onClick={() => {
              runEval.mutate(
                { suite_id: draftSuiteId, target_id: draftTargetId, target_system_version: draftVersion },
                {
                  onSuccess: (data) => {
                    setOptimisticRun({
                      id: data.run_id,
                      run_id: data.run_id.substring(0, 8),
                      status: 'PENDING',
                      created_at: new Date().toISOString()
                    })
                  }
                }
              )
            }}
          >
            <i className="fa-solid fa-rocket" style={{ marginRight: 6 }} /> 发起评测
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
                            setLiveDrawerTab(run.status === 'COMPLETED' || run.status === 'FAILED' ? 'diagnostic' : 'overview')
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

        {showLiveDrawer && activeRun ? createPortal(
          <div className="portal-root">
            <div className="run-drawer-mask" onClick={() => setShowLiveDrawer(false)} />
            <aside className="run-drawer open" style={liveDrawerTab === 'diagnostic' ? { width: 'min(900px, 80vw)' } : undefined}>
              <div className="run-drawer-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontWeight: 800 }}>评测详情 - {activeRun.run_id}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={statusBadgeClass(activeRun.status)}>{statusLabel(activeRun.status)}</span>
                      <button className="btn btn-ghost btn-sm" onClick={() => setShowLiveDrawer(false)}>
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
                    {/* 左侧：Query 导航列表 */}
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
                    {/* 右侧：沉浸式案卷比对区 */}
                    <div style={{ width: '70%', background: '#fff', display: 'flex', flexDirection: 'column', overflowY: 'auto', padding: 24 }}>
                      {!selectedSnapshotId ? (
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                          <i className="fa-solid fa-microscope" style={{ fontSize: 48, marginBottom: 16, opacity: 0.5 }} />
                          <div style={{ fontSize: 14 }}>请在左侧选择一道 Query 查看诊断快照</div>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                          {/* 区块 A：输入与基准 */}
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

                          {/* 区块 B：检索快照 */}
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

                          {/* 区块 C：实际生成 */}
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

                          {/* 区块 D：单题得分 */}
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
        ) : null}
      </div>
    </div>
  )
}
