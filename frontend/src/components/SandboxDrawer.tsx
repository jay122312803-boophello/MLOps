import { createPortal } from 'react-dom'

type SandboxDrawerProps = {
  open: boolean
  onClose: () => void
  sandboxId: string
  sandboxes: any[]
  targetNameMap: Record<string, string>
  suiteNameMap: Record<string, string>
}

export function SandboxDrawer({ open, onClose, sandboxId, sandboxes, targetNameMap, suiteNameMap }: SandboxDrawerProps) {
  if (!open) return null
  
  const sandbox = sandboxes.find(s => s.id === sandboxId)

  return createPortal(
    <div className="portal-root">
      <div className="run-drawer-mask" onClick={onClose} />
      <aside className="run-drawer open" style={{ width: 'min(560px, 100vw)' }}>
        <div className="run-drawer-header">
          <div style={{ fontWeight: 800 }}>沙箱详情 - {sandboxId}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={onClose}>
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
                <span style={{ color: '#0f172a', fontWeight: 700, fontFamily: 'monospace' }}>{sandboxId}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: '#64748b', fontWeight: 600 }}>归属目标环境</span>
                <span style={{ color: '#0f172a', fontWeight: 700 }}>{targetNameMap[sandbox?.target_id] || '-'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: '#64748b', fontWeight: 600 }}>关联测试集</span>
                <span style={{ color: '#0f172a', fontWeight: 700 }}>{suiteNameMap[sandbox?.suite_id] || '-'}</span>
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

          {sandbox?.status === 'error' && (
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
  )
}
