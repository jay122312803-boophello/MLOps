import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TargetConfig } from '../types/eval'

type StepResult = {
  ok: boolean
  step_key: string
  context: Record<string, unknown>
  trace?: { request: Record<string, unknown>; response: Record<string, unknown>; elapsed_ms?: number | null }
  error_message?: string
  result?: Record<string, unknown>
}

type TargetDiagnosticDrawerProps = {
  open: boolean
  onClose: () => void
  target: TargetConfig | null
  uploadingProbe: boolean
  runningStep: boolean
  onUploadProbe: (file: File) => Promise<{ token: string; filename: string; size: number }>
  onExecuteStep: (payload: { target_id: string; step_key: string; context: Record<string, unknown>; overrides: Record<string, unknown> }) => Promise<StepResult>
}

const DIAG_STEPS = [
  { key: 'step1_create_space', title: '1. 创建沙箱' },
  { key: 'step2_get_space_id', title: '2. 获取空间 ID' },
  { key: 'step3_upload_file', title: '3. 上传探针文件' },
  { key: 'step4_check_file', title: '4. 文件检查' },
  { key: 'step5_save_file', title: '5. 保存并触发解析' },
  { key: 'step6_poll_file_list', title: '6. 查询解析状态' },
  { key: 'step7_publish_file', title: '7. 发布向量' },
  { key: 'step8_fetch_chunks', title: '8. 获取片段' },
  { key: 'step9_execute_qa', title: '9. 流式问答' },
  { key: 'step10_cleanup', title: '10. 清理' }
]

export function TargetDiagnosticDrawer({
  open,
  onClose,
  target,
  uploadingProbe,
  runningStep,
  onUploadProbe,
  onExecuteStep
}: TargetDiagnosticDrawerProps) {
  const [contextState, setContextState] = useState<Record<string, unknown>>({})
  const [stepLogs, setStepLogs] = useState<Record<string, StepResult>>({})
  const [selectedStepKey, setSelectedStepKey] = useState<string>(DIAG_STEPS[0].key)
  const [overrideSpaceId, setOverrideSpaceId] = useState('')
  const [overrideKnId, setOverrideKnId] = useState('')
  const [overrideQuery, setOverrideQuery] = useState('请总结该知识库核心内容')
  const [probeFilename, setProbeFilename] = useState('')

  const selectedResult = stepLogs[selectedStepKey]

  const mergedOverrides = useMemo(() => {
    const overrides: Record<string, unknown> = {}
    if (overrideSpaceId.trim()) overrides.space_id = overrideSpaceId.trim()
    if (overrideKnId.trim()) overrides.kn_id = overrideKnId.trim()
    if (overrideQuery.trim()) overrides.query = overrideQuery.trim()
    return overrides
  }, [overrideSpaceId, overrideKnId, overrideQuery])

  if (!open || !target) return null

  const runOneStep = async (stepKey: string) => {
    const result = await onExecuteStep({
      target_id: target.id,
      step_key: stepKey,
      context: contextState,
      overrides: mergedOverrides
    })
    setStepLogs((prev) => ({ ...prev, [stepKey]: result }))
    setContextState(result.context || {})
    setSelectedStepKey(stepKey)
  }

  const runAll = async () => {
    let rollingContext: Record<string, unknown> = contextState
    for (const step of DIAG_STEPS) {
      const result = await onExecuteStep({
        target_id: target.id,
        step_key: step.key,
        context: rollingContext,
        overrides: mergedOverrides
      })
      setStepLogs((prev) => ({ ...prev, [step.key]: result }))
      rollingContext = result.context || {}
      setContextState(rollingContext)
      setSelectedStepKey(step.key)
      if (!result.ok) break
    }
  }

  return createPortal(
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <aside className="drawer" style={{ width: 'min(1200px, 96vw)' }}>
        <div className="drawer-header">
          <div style={{ fontWeight: 800 }}>适配器深度连通性测试 - {target.name}</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="drawer-body" style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 12, padding: 12 }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, overflow: 'auto' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 10 }}>上下文重写</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              <input className="form-input" placeholder="可选：指定 spaceId" value={overrideSpaceId} onChange={(e) => setOverrideSpaceId(e.target.value)} />
              <input className="form-input" placeholder="可选：指定 kn_id" value={overrideKnId} onChange={(e) => setOverrideKnId(e.target.value)} />
              <input className="form-input" placeholder="步骤9测试 query" value={overrideQuery} onChange={(e) => setOverrideQuery(e.target.value)} />
              <label className="btn btn-outline" style={{ justifyContent: 'center' }}>
                <i className={`fa-solid ${uploadingProbe ? 'fa-spinner fa-spin' : 'fa-upload'}`} />
                {uploadingProbe ? '上传中...' : '上传探针文件'}
                <input
                  type="file"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    const res = await onUploadProbe(file)
                    setProbeFilename(res.filename)
                    setContextState((prev) => ({ ...prev, probe_file_path: res.token }))
                  }}
                />
              </label>
              {probeFilename ? <div style={{ fontSize: 12, color: '#64748b' }}>当前探针文件：{probeFilename}</div> : null}
            </div>
            <button className="btn btn-primary" style={{ width: '100%', marginBottom: 10 }} onClick={runAll} disabled={runningStep}>
              <i className={`fa-solid ${runningStep ? 'fa-spinner fa-spin' : 'fa-play'}`} />
              开始全链路诊断
            </button>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {DIAG_STEPS.map((step) => {
                const log = stepLogs[step.key]
                const statusColor = !log ? '#94a3b8' : log.ok ? '#10b981' : '#ef4444'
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
                  </div>
                )
              })}
            </div>
          </div>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', display: 'grid', gridTemplateRows: '1fr 1fr' }}>
            <div style={{ borderBottom: '1px solid #e2e8f0', padding: 12, overflow: 'auto', background: '#0b1220', color: '#dbeafe' }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Request</div>
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 12, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}>
                {JSON.stringify(selectedResult?.trace?.request || {}, null, 2)}
              </pre>
            </div>
            <div style={{ padding: 12, overflow: 'auto', background: '#111827', color: '#d1fae5' }}>
              <div style={{ fontWeight: 700, marginBottom: 8, color: selectedResult?.ok === false ? '#fecaca' : '#86efac' }}>
                Response {selectedResult?.error_message ? `(ERROR: ${selectedResult.error_message})` : ''}
              </div>
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 12, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' }}>
                {JSON.stringify(selectedResult?.trace?.response || selectedResult?.result || {}, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      </aside>
    </>,
    document.body
  )
}
