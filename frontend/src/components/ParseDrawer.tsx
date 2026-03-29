import { createPortal } from 'react-dom'

type ParseDrawerProps = {
  open: boolean
  onClose: () => void
  runId: string
}

export function ParseDrawer({ open, onClose, runId }: ParseDrawerProps) {
  if (!open) return null

  return createPortal(
    <div className="portal-root">
      <div className="run-drawer-mask" onClick={onClose} />
      <aside className="run-drawer open" style={{ width: 'min(900px, 80vw)' }}>
        <div className="run-drawer-header">
          <div style={{ fontWeight: 800 }}>分块快照诊断 - {runId}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={onClose}>
              <i className="fa-solid fa-xmark" />
            </button>
          </div>
        </div>
        <div className="run-drawer-body" style={{ padding: '16px 24px' }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc', padding: 16, color: '#475569', lineHeight: 1.8 }}>
            当前环境已移除前端模拟分块快照数据。请接入真实解析详情接口后在此展示文档分块结果。
          </div>
        </div>
      </aside>
    </div>,
    document.body
  )
}
