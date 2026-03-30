import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

type ParseDrawerProps = {
  open: boolean
  onClose: () => void
  runId: string
}

type StepResult = {
  trace?: { request?: Record<string, unknown>; response?: Record<string, unknown>; elapsed_ms?: number | null }
  result?: Record<string, unknown>
  error_message?: string
}

export function ParseDrawer({ open, onClose, runId }: ParseDrawerProps) {
  const [runningStep, setRunningStep] = useState(false)
  const [contextState, setContextState] = useState<Record<string, unknown>>({})
  const [localStepLogs, setLocalStepLogs] = useState<Record<string, StepResult>>({})
  const [selectedStepKey, setSelectedStepKey] = useState<string>('')
  const [overrideSpaceId, setOverrideSpaceId] = useState('')
  const [overrideKnId, setOverrideKnId] = useState('')

  const detailQuery = useQuery({
    queryKey: ['parse-run-detail', runId],
    queryFn: async () => (await api.get<any>(`/parse-runs/${runId}`)).data,
    enabled: open && !!runId,
    refetchInterval: (query) => {
      const status = (query.state.data as any)?.status
      return status === 'RUNNING' ? 1500 : false
    }
  })

  const processSteps = detailQuery.data?.process_steps || []
  const persistedStepResults = detailQuery.data?.step_results || {}
  const runtimeContext = detailQuery.data?.runtime?.context || {}
  const globalError = detailQuery.data?.api_plan?.error || null

  useEffect(() => {
    const availableKeys = processSteps.map((s: any) => s.key)
    if (availableKeys.length === 0) return
    const failed = processSteps.find((s: any) => s.status === 'failed')
    const running = processSteps.find((s: any) => s.status === 'running')
    if (failed?.key) {
      setSelectedStepKey(failed.key)
      return
    }
    if (running?.key) {
      setSelectedStepKey(running.key)
      return
    }
    if (!selectedStepKey || !availableKeys.includes(selectedStepKey)) {
      setSelectedStepKey(availableKeys[0])
    }
  }, [selectedStepKey, processSteps])

  useEffect(() => {
    if (Object.keys(contextState).length === 0 && runtimeContext && typeof runtimeContext === 'object') {
      setContextState(runtimeContext)
    }
  }, [contextState, runtimeContext])

  const selectedStepPayload = useMemo<StepResult | null>(() => {
    if (!selectedStepKey) return null
    return localStepLogs[selectedStepKey] || persistedStepResults[selectedStepKey] || null
  }, [selectedStepKey, localStepLogs, persistedStepResults])

  const mergedOverrides = useMemo(() => {
    const overrides: Record<string, unknown> = {}
    if (overrideSpaceId.trim()) {
      overrides.space_id = overrideSpaceId.trim()
      overrides.target_space_id = overrideSpaceId.trim()
    }
    if (overrideKnId.trim()) {
      overrides.kn_id = overrideKnId.trim()
    }
    return overrides
  }, [overrideSpaceId, overrideKnId])

  if (!open) return null

  const runOneStep = async (stepKey: string) => {
    setRunningStep(true)
    try {
      const res = (
        await api.post<{
          ok: boolean
          step_key: string
          context: Record<string, unknown>
          trace?: { request?: Record<string, unknown>; response?: Record<string, unknown>; elapsed_ms?: number | null }
          error_message?: string
          result?: Record<string, unknown>
        }>(`/parse-runs/${runId}/execute-step`, {
          step_key: stepKey,
          context: contextState,
          overrides: mergedOverrides
        })
      ).data
      setLocalStepLogs((prev) => ({
        ...prev,
        [stepKey]: {
          trace: res.trace,
          result: res.result,
          error_message: res.error_message
        }
      }))
      setContextState(res.context || {})
      setSelectedStepKey(stepKey)
      await detailQuery.refetch()
    } finally {
      setRunningStep(false)
    }
  }

  const runAll = async () => {
    for (const step of processSteps) {
      await runOneStep(step.key)
      const latest = await api.get<any>(`/parse-runs/${runId}`)
      const latestStep = (latest.data?.process_steps || []).find((x: any) => x.key === step.key)
      if (latestStep?.status === 'failed') break
    }
  }

  return createPortal(
    <div className="portal-root">
      <div className="run-drawer-mask" onClick={onClose} />
      <aside className="run-drawer open" style={{ width: 'min(1200px, 96vw)' }}>
        <div className="run-drawer-header">
          <div style={{ fontWeight: 800 }}>分块快照诊断 - {runId}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={onClose}>
              <i className="fa-solid fa-xmark" />
            </button>
          </div>
        </div>
        <div className="run-drawer-body" style={{ padding: 12 }}>
          {detailQuery.isLoading ? (
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc', padding: 16, color: '#475569' }}>正在加载解析详情...</div>
          ) : detailQuery.isError ? (
            <div style={{ border: '1px solid #fecaca', borderRadius: 10, background: '#fef2f2', padding: 16, color: '#b91c1c' }}>解析详情加载失败，请稍后重试。</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 12 }}>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, overflow: 'auto', maxHeight: '78vh' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 10 }}>上下文重写</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                  <input className="form-input" placeholder="可选：指定 spaceId" value={overrideSpaceId} onChange={(e) => setOverrideSpaceId(e.target.value)} />
                  <input className="form-input" placeholder="可选：指定 kn_id" value={overrideKnId} onChange={(e) => setOverrideKnId(e.target.value)} />
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    测试集：{detailQuery.data?.suite_name || '-'} ｜ 目标环境：{detailQuery.data?.target_name || '-'} ｜ 文档数：{detailQuery.data?.doc_count ?? 0}
                  </div>
                </div>
                <button className="btn btn-primary" style={{ width: '100%', marginBottom: 10 }} onClick={runAll} disabled={runningStep}>
                  <i className={`fa-solid ${runningStep ? 'fa-spinner fa-spin' : 'fa-play'}`} />
                  开始全链路诊断
                </button>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(processSteps || []).map((step: any) => {
                    const log = localStepLogs[step.key] || persistedStepResults[step.key]
                    const statusColor = step.status === 'failed' ? '#ef4444' : step.status === 'done' ? '#10b981' : step.status === 'running' ? '#3b82f6' : (!log ? '#94a3b8' : '#10b981')
                    return (
                      <div key={step.key} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <button className="btn btn-ghost btn-sm" style={{ color: selectedStepKey === step.key ? '#2563eb' : '#334155' }} onClick={() => setSelectedStepKey(step.key)}>
                            <i className="fa-solid fa-circle" style={{ fontSize: 8, color: statusColor }} />
                            {step.title}
                          </button>
                          <button className="btn btn-outline btn-sm" onClick={() => runOneStep(step.key)} disabled={runningStep}>
                            <i className={`fa-solid ${runningStep ? 'fa-spinner fa-spin' : 'fa-play'}`} />
                            运行
                          </button>
                        </div>
                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 6, wordBreak: 'break-all' }}>{step.endpoint || '未配置'}</div>
                        {step.note ? <div style={{ marginTop: 4, color: '#64748b', fontSize: 12 }}>{step.note}</div> : null}
                      </div>
                    )
                  })}
                </div>
              </div>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', display: 'grid', gridTemplateRows: '1fr 1fr' }}>
                <div style={{ borderBottom: '1px solid #e2e8f0', padding: 12, overflow: 'auto', background: '#0b1220', color: '#dbeafe' }}>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Request</div>
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 12, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}>
                    {JSON.stringify(selectedStepPayload?.trace?.request || {}, null, 2)}
                  </pre>
                </div>
                <div style={{ padding: 12, overflow: 'auto', background: '#111827', color: '#d1fae5' }}>
                  <div style={{ fontWeight: 700, marginBottom: 8, color: (selectedStepPayload?.error_message || globalError) ? '#fecaca' : '#86efac' }}>
                    Response {(selectedStepPayload?.error_message || globalError?.message) ? `(ERROR: ${selectedStepPayload?.error_message || globalError?.message})` : ''}
                  </div>
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 12, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}>
                    {JSON.stringify(selectedStepPayload?.trace?.response || selectedStepPayload?.result || {}, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>,
    document.body
  )
}
