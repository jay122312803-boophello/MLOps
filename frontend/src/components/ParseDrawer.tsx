import { useState } from 'react'
import { createPortal } from 'react-dom'
import { UiSelect } from './UiSelect'

type ParseDrawerProps = {
  open: boolean
  onClose: () => void
  runId: string
}

export function ParseDrawer({ open, onClose, runId }: ParseDrawerProps) {
  const [parseSelectedDoc, setParseSelectedDoc] = useState('金融合规操作指南_v2.pdf')

  if (!open) return null

  return createPortal(
    <div className="portal-root">
      <div className="run-drawer-mask" onClick={onClose} />
      <aside className="run-drawer open" style={{ width: 'min(900px, 80vw)' }}>
        <div className="run-drawer-header">
          <div style={{ fontWeight: 800 }}>分块快照诊断 - {runId}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="status-badge success">COMPLETED</span>
            <button className="btn btn-ghost btn-sm" onClick={onClose}>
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
  )
}
