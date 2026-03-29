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

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc', padding: 16, color: '#475569', lineHeight: 1.8 }}>
            当前已移除沙箱详情中的模拟容量指标与模拟错误堆栈。后续可接入目标系统真实监控接口展示详情数据。
          </div>
        </div>
      </aside>
    </div>,
    document.body
  )
}
