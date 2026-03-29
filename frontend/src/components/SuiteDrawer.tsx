import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TestSuite } from '../types/eval'

type SuiteDrawerProps = {
  open: boolean
  onClose: () => void
  suite: TestSuite | null
  onSave: (payload: { name: string; description?: string }) => void
  isPending: boolean
}

export function SuiteDrawer({ open, onClose, suite, onSave, isPending }: SuiteDrawerProps) {
  const [suiteName, setSuiteName] = useState('Phase1 混淆测试集')
  const [suiteDescription, setSuiteDescription] = useState('用于评估高混淆知识库的基准测试集')
  const [suiteUploadFiles, setSuiteUploadFiles] = useState('')

  useEffect(() => {
    if (open) {
      if (suite) {
        setSuiteName(suite.name)
        setSuiteDescription(suite.description || '')
      } else {
        setSuiteName('Phase1 混淆测试集')
        setSuiteDescription('用于评估高混淆知识库的基准测试集')
      }
      setSuiteUploadFiles('')
    }
  }, [open, suite])

  if (!open) return null

  return createPortal(
    <div className="portal-root">
      <div className="run-drawer-mask" onClick={onClose} />
      <aside className="run-drawer open">
        <div className="run-drawer-header">
          <div style={{ fontWeight: 800 }}>{suite ? '编辑测试集' : '新建测试集'}</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="run-drawer-body">
          <div className="form-item">
            <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>名称</label>
            <input className="form-input" style={{ background: '#fff' }} value={suiteName} onChange={(e) => setSuiteName(e.target.value)} />
          </div>
          <div className="form-item">
            <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>描述</label>
            <textarea className="form-input" style={{ background: '#fff' }} rows={4} value={suiteDescription} onChange={(e) => setSuiteDescription(e.target.value)} />
          </div>
          <div className="form-item">
            <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>文档上传（预留）</label>
            <input className="form-input" style={{ background: '#fff' }} value={suiteUploadFiles} onChange={(e) => setSuiteUploadFiles(e.target.value)} placeholder="示例：confuse_a.pdf, confuse_b.pdf" />
          </div>
        </div>
        <div className="drawer-footer" style={{ padding: '16px 24px', borderTop: '1px solid rgba(226,232,240,0.8)', display: 'flex', justifyContent: 'flex-end', gap: 12, background: 'white' }}>
          <button className="btn btn-outline" onClick={onClose}>取消</button>
          <button
            className="btn btn-primary"
            disabled={!suiteName.trim() || isPending}
            onClick={() => onSave({ name: suiteName, description: suiteDescription })}
          >
            保存
          </button>
        </div>
      </aside>
    </div>,
    document.body
  )
}
