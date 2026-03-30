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

type ParseChunkFile = {
  kn_id?: string
  file_name?: string
  chunk_count?: number
  chunks?: unknown[]
}

type SnapshotStepStatus = 'pending' | 'running' | 'done' | 'failed'

const CHUNK_TEXT_FIELDS = ['text', 'content', 'chunk', 'nodeText', 'value']
const CHUNK_PAGE_FIELDS = ['page', 'pageNo', 'page_num', 'pageIndex', 'source_page']

function extractChunkText(item: unknown): string {
  if (typeof item === 'string') return item
  if (!item || typeof item !== 'object') return ''
  const obj = item as Record<string, unknown>
  for (const key of CHUNK_TEXT_FIELDS) {
    const value = obj[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  if (Array.isArray(obj.paragraphs)) {
    const text = obj.paragraphs.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).join('\n')
    if (text) return text
  }
  try {
    return JSON.stringify(item, null, 2)
  } catch {
    return String(item)
  }
}

function extractChunkPage(item: unknown): string | null {
  if (!item || typeof item !== 'object') return null
  const obj = item as Record<string, unknown>
  for (const key of CHUNK_PAGE_FIELDS) {
    const value = obj[key]
    if (value !== undefined && value !== null && String(value).trim()) return String(value)
  }
  return null
}

function normalizeStepStatus(status: unknown): SnapshotStepStatus {
  const value = String(status || '').toLowerCase()
  if (value === 'done' || value === 'completed' || value === 'success' || value === 'succeeded') return 'done'
  if (value === 'failed' || value === 'error') return 'failed'
  if (value === 'running' || value === 'in_progress') return 'running'
  return 'pending'
}

export function ParseDrawer({ open, onClose, runId }: ParseDrawerProps) {
  const [runningStep, setRunningStep] = useState(false)
  const [contextState, setContextState] = useState<Record<string, unknown>>({})
  const [localStepLogs, setLocalStepLogs] = useState<Record<string, StepResult>>({})
  const [snapshotStepState, setSnapshotStepState] = useState<Record<string, { status: string; note?: string }>>({})
  const [snapshotError, setSnapshotError] = useState<string | null>(null)
  const [autoTabPending, setAutoTabPending] = useState(false)
  const [selectedStepKey, setSelectedStepKey] = useState<string>('')
  const [activeTab, setActiveTab] = useState<'snapshot' | 'debugger'>('snapshot')
  const [selectedDocKey, setSelectedDocKey] = useState('')
  const [selectedDocQuerying, setSelectedDocQuerying] = useState(false)
  const [selectedDocChunkMap, setSelectedDocChunkMap] = useState<Record<string, unknown[]>>({})
  const [selectedDocResolveInfo, setSelectedDocResolveInfo] = useState<string>('')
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
  const runtimeContext = detailQuery.data?.runtime?.context && typeof detailQuery.data?.runtime?.context === 'object'
    ? (detailQuery.data.runtime.context as Record<string, unknown>)
    : null
  const globalError = detailQuery.data?.api_plan?.error || null
  const runtimeFileChunks = detailQuery.data?.runtime?.file_chunks
  const step8FileChunks = (persistedStepResults?.step8_fetch_chunks?.file_chunks || persistedStepResults?.step8_fetch_chunks?.result?.file_chunks) as ParseChunkFile[] | undefined
  const step6Result = persistedStepResults?.step6_poll_file_list
  const step8Result = persistedStepResults?.step8_fetch_chunks
  const suiteDocuments = Array.isArray(detailQuery.data?.documents) ? detailQuery.data.documents : []
  const fileChunks: ParseChunkFile[] = useMemo(() => {
    if (Array.isArray(runtimeFileChunks)) return runtimeFileChunks as ParseChunkFile[]
    if (Array.isArray(step8FileChunks)) return step8FileChunks
    return []
  }, [runtimeFileChunks, step8FileChunks])
  const failedStep = useMemo(() => processSteps.find((s: any) => s.status === 'failed'), [processSteps])
  const step6Pages = useMemo(() => {
    const resultPages = step6Result?.result?.data?.pages || step6Result?.result?.pages
    if (Array.isArray(resultPages)) return resultPages
    const tracePages = step6Result?.trace?.response?.body?.data?.pages
    if (Array.isArray(tracePages)) return tracePages
    return []
  }, [step6Result])
  const knNameMap = useMemo(() => {
    const entries = step6Pages
      .filter((item: any) => item && item.id !== undefined && item.id !== null)
      .map((item: any) => [String(item.id), String(item.name || '')] as const)
      .filter(([, name]) => !!name)
    return new Map(entries)
  }, [step6Pages])
  const fileNameKnIdMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of step6Pages as any[]) {
      if (!item || item.id === undefined || item.id === null) continue
      const name = String(item.name || '').trim()
      if (!name) continue
      if (!map.has(name)) map.set(name, String(item.id))
    }
    return map
  }, [step6Pages])
  const knIdCandidates = useMemo(() => {
    const ids: string[] = []
    for (const item of step6Pages as any[]) {
      if (!item || item.id === undefined || item.id === null) continue
      ids.push(String(item.id))
    }
    const runtimeKnIds = detailQuery.data?.runtime?.kn_ids
    if (Array.isArray(runtimeKnIds)) {
      for (const item of runtimeKnIds) ids.push(String(item))
    }
    const traceKnIds = (step8Result as any)?.trace?.request?.kn_ids
    if (Array.isArray(traceKnIds)) {
      for (const item of traceKnIds) ids.push(String(item))
    }
    return Array.from(new Set(ids.filter((id) => !!id)))
  }, [step6Pages, detailQuery.data?.runtime?.kn_ids, step8Result])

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
    if (!open) return
    setAutoTabPending(true)
  }, [open, runId])

  useEffect(() => {
    if (!open || !autoTabPending) return
    if (detailQuery.data?.status === 'FAILED') {
      setActiveTab('debugger')
      setAutoTabPending(false)
      return
    }
    if (detailQuery.data?.status === 'COMPLETED') {
      setActiveTab('snapshot')
      setAutoTabPending(false)
      return
    }
    if (detailQuery.data?.status) {
      setAutoTabPending(false)
    }
  }, [open, autoTabPending, detailQuery.data?.status])

  useEffect(() => {
    if (activeTab === 'debugger' && failedStep?.key) {
      setSelectedStepKey(failedStep.key)
    }
  }, [activeTab, failedStep])

  useEffect(() => {
    if (!open || !runtimeContext) return
    if (Object.keys(runtimeContext).length === 0) return
    setContextState((prev) => (Object.keys(prev).length === 0 ? runtimeContext : prev))
  }, [open, runtimeContext, runId])

  const chunkEntries = useMemo(() => {
    return fileChunks.map((item, index) => {
      const mappedName = item.kn_id ? knNameMap.get(String(item.kn_id)) : ''
      const suiteName = String(suiteDocuments[index]?.filename || '').trim()
      const resolvedName = item.file_name || mappedName || suiteName || (item.kn_id ? `kn_${item.kn_id}` : `文档 ${index + 1}`)
      return { resolvedName, chunks: Array.isArray(item.chunks) ? item.chunks : [], item }
    })
  }, [fileChunks, knNameMap, suiteDocuments])

  const docChunkMap = useMemo(() => {
    const map = new Map<string, unknown[]>()
    for (const entry of chunkEntries) {
      const prev = map.get(entry.resolvedName) || []
      map.set(entry.resolvedName, [...prev, ...entry.chunks])
    }
    return map
  }, [chunkEntries])

  const documentOptions = useMemo(() => {
    const fromSuite = suiteDocuments
      .map((doc: any) => String(doc?.filename || '').trim())
      .filter((name: string) => !!name)
      .map((name: string) => ({ key: name, name }))
    const extra = Array.from(docChunkMap.keys())
      .filter((name: string) => !fromSuite.some((doc: { key: string; name: string }) => doc.key === name))
      .map((name: string) => ({ key: name, name }))
    return [...fromSuite, ...extra]
  }, [suiteDocuments, docChunkMap])

  useEffect(() => {
    if (!documentOptions.length) {
      setSelectedDocKey('')
      return
    }
    if (selectedDocKey && !documentOptions.some((d) => d.key === selectedDocKey)) {
      setSelectedDocKey('')
    }
  }, [documentOptions, selectedDocKey])

  const selectedStepPayload = useMemo<StepResult | null>(() => {
    if (!selectedStepKey) return null
    return localStepLogs[selectedStepKey] || persistedStepResults[selectedStepKey] || null
  }, [selectedStepKey, localStepLogs, persistedStepResults])

  const selectedDocChunks = useMemo(() => {
    if (!selectedDocKey) return []
    if (Array.isArray(selectedDocChunkMap[selectedDocKey])) return selectedDocChunkMap[selectedDocKey]
    return docChunkMap.get(selectedDocKey) || []
  }, [docChunkMap, selectedDocKey, selectedDocChunkMap])
  const selectedDocChunkCards = useMemo(() => {
    return selectedDocChunks.map((chunk, index) => {
      const text = extractChunkText(chunk)
      const page = extractChunkPage(chunk)
      return {
        index: index + 1,
        text,
        page,
        length: text.length
      }
    })
  }, [selectedDocChunks])
  const totalChunkCount = useMemo(() => {
    if (typeof detailQuery.data?.chunk_count === 'number' && detailQuery.data.chunk_count > 0) return detailQuery.data.chunk_count
    return fileChunks.reduce((sum, item) => sum + (Array.isArray(item.chunks) ? item.chunks.length : Number(item.chunk_count || 0)), 0)
  }, [detailQuery.data?.chunk_count, fileChunks])
  const parsedDocSuccessCount = useMemo(() => {
    const count = documentOptions.filter((doc) => (docChunkMap.get(doc.key) || []).length > 0).length
    if (count > 0) return count
    return totalChunkCount > 0 ? 1 : 0
  }, [documentOptions, docChunkMap, totalChunkCount])
  const totalDocs = Number(detailQuery.data?.doc_count || documentOptions.length || 0)
  const getStepStatus = (key: string) => {
    if (snapshotStepState[key]?.status) return normalizeStepStatus(snapshotStepState[key].status)
    const found = processSteps.find((step: any) => step.key === key)
    return normalizeStepStatus(found?.status)
  }
  const getStepNote = (key: string) => {
    if (snapshotStepState[key]?.note) return snapshotStepState[key].note
    const found = processSteps.find((step: any) => step.key === key)
    return found?.note || ''
  }
  const stageCards = useMemo(() => {
    const groups = [
      { key: 'sandbox', title: '沙箱准备', stepKeys: ['step1_create_space', 'step2_get_space_id'] },
      { key: 'parse', title: '文件上传解析', stepKeys: ['step3_upload_file', 'step4_check_file', 'step5_save_file', 'step6_poll_file_list'] },
      { key: 'publish', title: '文件发布', stepKeys: ['step7_publish_file'] },
      { key: 'chunk', title: '获取片段', stepKeys: ['step8_fetch_chunks'] }
    ]
    return groups.map((group) => {
      const statusList = group.stepKeys.map((stepKey) => ({ key: stepKey, status: getStepStatus(stepKey), note: getStepNote(stepKey) }))
      const failed = statusList.find((step) => step.status === 'failed')
      const running = statusList.find((step) => step.status === 'running')
      const doneCount = statusList.filter((step) => step.status === 'done').length
      const total = statusList.length || group.stepKeys.length
      const status: SnapshotStepStatus = failed
        ? 'failed'
        : doneCount >= total
          ? 'done'
          : running || doneCount > 0
            ? 'running'
            : 'pending'
      return {
        key: group.key,
        title: group.title,
        status,
        progressText: `${Math.min(doneCount, total)}/${total}`,
        error: failed?.note || null
      }
    })
  }, [processSteps, snapshotStepState])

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

  const executeSteps = async (steps: any[], initialContext: Record<string, unknown>) => {
    let rollingContext: Record<string, unknown> = initialContext
    setRunningStep(true)
    setSnapshotError(null)
    try {
      for (const step of steps) {
        setSnapshotStepState((prev) => ({ ...prev, [step.key]: { status: 'running' } }))
        const res = (
          await api.post<{
            ok: boolean
            step_key: string
            context: Record<string, unknown>
            trace?: { request?: Record<string, unknown>; response?: Record<string, unknown>; elapsed_ms?: number | null }
            error_message?: string
            result?: Record<string, unknown>
          }>(`/parse-runs/${runId}/execute-step`, {
            step_key: step.key,
            context: rollingContext,
            overrides: mergedOverrides
          })
        ).data
        setLocalStepLogs((prev) => ({
          ...prev,
          [step.key]: {
            trace: res.trace,
            result: res.result,
            error_message: res.error_message
          }
        }))
        rollingContext = res.context || {}
        setContextState(rollingContext)
        setSelectedStepKey(step.key)
        const latest = await api.get<any>(`/parse-runs/${runId}`)
        const latestStep = (latest.data?.process_steps || []).find((x: any) => x.key === step.key)
        const latestStatus = normalizeStepStatus(latestStep?.status || (res.ok ? 'done' : 'failed'))
        const latestNote = latestStep?.note || res.error_message || ''
        setSnapshotStepState((prev) => ({ ...prev, [step.key]: { status: latestStatus, note: latestNote } }))
        if (latestStatus === 'failed') {
          setSnapshotError(latestNote || '步骤执行失败，请切换链路诊断查看详情')
          break
        }
      }
    } finally {
      setRunningStep(false)
    }
    await detailQuery.refetch()
  }

  const runAll = async () => {
    await executeSteps(processSteps, contextState)
  }

  const retryAndRun = async () => {
    setRunningStep(true)
    try {
      await api.post(`/parse-runs/${runId}/retry?background=false`)
      setLocalStepLogs({})
      setSnapshotStepState({})
      setSnapshotError(null)
      setSelectedDocChunkMap({})
      setContextState({})
      setSelectedStepKey('')
      const refreshed = (await api.get<any>(`/parse-runs/${runId}`)).data
      const refreshedSteps = Array.isArray(refreshed?.process_steps) ? refreshed.process_steps : []
      const baseContext = refreshed?.runtime?.context && typeof refreshed.runtime.context === 'object' ? refreshed.runtime.context : {}
      await executeSteps(refreshedSteps, baseContext)
    } finally {
      setRunningStep(false)
    }
  }

  const onSelectDocument = async (docName: string) => {
    setSelectedDocKey(docName)
    setSelectedDocResolveInfo('')
    if (!docName) return
    let knId = fileNameKnIdMap.get(docName)
    let resolveSource = ''
    if (knId) resolveSource = 'name->id 映射(step6)'
    if (!knId) {
      const docIndex = documentOptions.findIndex((doc) => doc.key === docName)
      if (docIndex >= 0 && knIdCandidates[docIndex]) {
        knId = knIdCandidates[docIndex]
        resolveSource = '下标兜底(knIdCandidates)'
      } else if (docIndex >= 0 && fileChunks[docIndex]?.kn_id) {
        knId = String(fileChunks[docIndex].kn_id)
        resolveSource = '下标兜底(fileChunks)'
      } else if (documentOptions.length === 1 && knIdCandidates.length === 1) {
        knId = knIdCandidates[0]
        resolveSource = '单文件兜底(knIdCandidates)'
      } else if (documentOptions.length === 1 && fileChunks.length === 1 && fileChunks[0]?.kn_id) {
        knId = String(fileChunks[0].kn_id)
        resolveSource = '单文件兜底(fileChunks)'
      } else if (fileChunks.length === 1 && fileChunks[0]?.kn_id) {
        knId = String(fileChunks[0].kn_id)
        resolveSource = '唯一分块兜底(fileChunks)'
      }
    }
    if (!knId) {
      const knownChunks = docChunkMap.get(docName)
      if (Array.isArray(knownChunks) && knownChunks.length > 0) {
        setSelectedDocChunkMap((prev) => ({ ...prev, [docName]: knownChunks }))
        setSelectedDocResolveInfo(`文件：${docName} ｜ 使用本地已缓存分块(${knownChunks.length}条)`)
        return
      }
    }
    if (!knId) {
      setSelectedDocResolveInfo(`文件：${docName} ｜ kn_id 解析失败`)
      setSnapshotError(`未找到文件 ${docName} 对应的 kn_id，请先执行查询解析状态`)
      return
    }
    setSelectedDocResolveInfo(`文件：${docName} ｜ kn_id：${knId} ｜ 来源：${resolveSource || '未知'}`)
    setSelectedDocQuerying(true)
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
          step_key: 'step8_fetch_chunks',
          context: contextState,
          overrides: { ...mergedOverrides, kn_id: knId }
        })
      ).data
      const resultFileChunks = (res.result as any)?.file_chunks
      const traceFileChunks = (res.trace as any)?.response?.body?.file_chunks
      const chunks = (Array.isArray(resultFileChunks) ? resultFileChunks : Array.isArray(traceFileChunks) ? traceFileChunks : [])
        .filter((item: any) => String(item?.kn_id || '') === knId)
        .flatMap((item: any) => (Array.isArray(item?.chunks) ? item.chunks : []))
      setSelectedDocChunkMap((prev) => ({ ...prev, [docName]: chunks }))
      setLocalStepLogs((prev) => ({
        ...prev,
        step8_fetch_chunks: {
          trace: res.trace,
          result: res.result,
          error_message: res.error_message
        }
      }))
      setContextState(res.context || contextState)
    } finally {
      setSelectedDocQuerying(false)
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
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button className={`btn btn-sm ${activeTab === 'snapshot' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('snapshot')}>
                  📄 分块快照
                </button>
                <button className={`btn btn-sm ${activeTab === 'debugger' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setActiveTab('debugger')}>
                  🛠️ 链路诊断
                </button>
              </div>
              {activeTab === 'snapshot' ? (
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, maxHeight: '78vh', overflow: 'auto', background: '#f8fafc' }}>
                  {(snapshotError || globalError?.message || failedStep?.note) ? (
                    <div style={{ border: '1px solid #fecaca', borderRadius: 10, background: '#fef2f2', color: '#b91c1c', padding: 10, marginBottom: 12 }}>
                      当前任务存在错误：{snapshotError || globalError?.message || failedStep?.note}
                    </div>
                  ) : null}
                  <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                    <button className="btn btn-primary btn-sm" onClick={runAll} disabled={runningStep}>
                      <i className={`fa-solid ${runningStep ? 'fa-spinner fa-spin' : 'fa-play'}`} />
                      发起解析
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={retryAndRun} disabled={runningStep}>
                      <i className={`fa-solid ${runningStep ? 'fa-spinner fa-spin' : 'fa-rotate-right'}`} />
                      重试任务
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginBottom: 12 }}>
                    {stageCards.map((stage) => {
                      const color =
                        stage.status === 'failed'
                          ? '#ef4444'
                          : stage.status === 'done'
                            ? '#10b981'
                            : stage.status === 'running'
                              ? '#3b82f6'
                              : '#94a3b8'
                      const statusText =
                        stage.status === 'failed'
                          ? '失败'
                          : stage.status === 'done'
                            ? '已完成'
                            : stage.status === 'running'
                              ? '进行中'
                              : '未开始'
                      return (
                        <div key={stage.key} style={{ border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff', padding: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 13 }}>{stage.title}</div>
                            <span style={{ fontSize: 11, color }}>{statusText}</span>
                          </div>
                          <div style={{ marginTop: 4, fontSize: 12, color: '#64748b' }}>步骤进度：{stage.progressText}</div>
                          {stage.error ? <div style={{ marginTop: 4, fontSize: 12, color: '#b91c1c' }}>{stage.error}</div> : null}
                        </div>
                      )
                    })}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginBottom: 12 }}>
                    <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff', padding: 10 }}>
                      <div style={{ color: '#64748b', fontSize: 12 }}>成功解析文档</div>
                      <div style={{ fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{parsedDocSuccessCount}/{totalDocs || 0}</div>
                    </div>
                    <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff', padding: 10 }}>
                      <div style={{ color: '#64748b', fontSize: 12 }}>总生成块数</div>
                      <div style={{ fontWeight: 800, color: '#0f172a', marginTop: 4 }}>{totalChunkCount}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <div style={{ fontSize: 12, color: '#64748b' }}>当前查看</div>
                    <select className="form-select" style={{ maxWidth: 320 }} value={selectedDocKey} onChange={(e) => onSelectDocument(e.target.value)}>
                      <option value="">请选择文件</option>
                      {documentOptions.map((doc) => (
                        <option key={doc.key} value={doc.key}>
                          📄 {doc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedDocResolveInfo ? (
                    <div style={{ marginTop: -4, marginBottom: 10, fontSize: 12, color: '#64748b' }}>
                      映射信息：{selectedDocResolveInfo}
                    </div>
                  ) : null}
                  {selectedDocQuerying ? (
                    <div style={{ border: '1px dashed #cbd5e1', borderRadius: 10, padding: 16, color: '#64748b', background: '#fff' }}>
                      正在查询该文件分块...
                    </div>
                  ) : !selectedDocKey ? (
                    <div style={{ border: '1px dashed #cbd5e1', borderRadius: 10, padding: 16, color: '#64748b', background: '#fff' }}>
                      请先在“当前查看”中选择文件，再查询对应分块。
                    </div>
                  ) : selectedDocChunkCards.length === 0 ? (
                    <div style={{ border: '1px dashed #cbd5e1', borderRadius: 10, padding: 16, color: '#64748b', background: '#fff' }}>
                      暂无分块内容。请先完成自动化解析，或切换到“链路诊断”执行步骤8。
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: 10 }}>
                      {selectedDocChunkCards.map((chunk) => (
                        <div key={chunk.index} style={{ border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff', overflow: 'hidden' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>Chunk #{chunk.index}</div>
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                              {chunk.page ? `Page: ${chunk.page} ｜ ` : ''}Length: {chunk.length}
                            </div>
                          </div>
                          <pre style={{ margin: 0, padding: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12, lineHeight: 1.6, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', color: '#1f2937' }}>
                            {chunk.text}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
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
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body
  )
}
