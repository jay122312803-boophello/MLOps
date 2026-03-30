import type { TargetConfig } from '../../types/eval'

type TargetListSectionProps = {
  filteredTargets: TargetConfig[]
  copiedTargetId: string
  pingPending: boolean
  deletePending: boolean
  onCopyUrl: (target: TargetConfig) => void
  onEdit: (target: TargetConfig) => void
  onPing: (target: TargetConfig) => void
  onDiagnostic: (target: TargetConfig) => void
  onDelete: (target: TargetConfig) => void
}

export function TargetListSection({
  filteredTargets,
  copiedTargetId,
  pingPending,
  deletePending,
  onCopyUrl,
  onEdit,
  onPing,
  onDiagnostic,
  onDelete
}: TargetListSectionProps) {
  return (
    <div className="asset-target-list">
      <div className="asset-table-wrap table-scroll" style={{ marginTop: 16 }}>
        <table className="asset-table">
          <thead>
            <tr>
              <th style={{ width: '20%' }}>名称</th>
              <th style={{ width: '35%' }}>API Base URL</th>
              <th style={{ width: '15%' }}>Token</th>
              <th style={{ width: '15%' }}>API 适配状态</th>
              <th style={{ width: '15%' }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {filteredTargets.map((target) => (
              <tr key={target.id}>
                <td style={{ fontWeight: 600, color: '#0f172a' }}>{target.name}</td>
                <td style={{ color: '#94a3b8' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{target.api_url}</span>
                    <button className="asset-icon-btn" style={{ width: 24, height: 24, fontSize: 12 }} data-tooltip="复制" onClick={() => onCopyUrl(target)}>
                      <i className={copiedTargetId === target.id ? 'fa-solid fa-check' : 'fa-regular fa-copy'} />
                    </button>
                  </div>
                </td>
                <td>
                  <span className={target.auth_token ? 'status-text success' : 'status-text pending'}>
                    <i className={target.auth_token ? 'fa-solid fa-shield-halved' : 'fa-solid fa-shield'} />
                    {target.auth_token ? '已配置' : '未配置'}
                  </span>
                </td>
                <td>
                  {Object.keys(target.schema_mapping || {}).length >= 4 ? (
                    <span style={{ color: '#10b981', fontWeight: 600, fontSize: 13 }}>已完全映射</span>
                  ) : (
                    <span style={{ color: '#f59e0b', fontWeight: 600, fontSize: 13 }}>缺少映射配置</span>
                  )}
                </td>
                <td>
                  <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                    <button className="asset-icon-btn primary" data-tooltip="编辑" onClick={() => onEdit(target)}>
                      <i className="fa-solid fa-pen-to-square" />
                    </button>
                    <button className="asset-icon-btn warning" data-tooltip="测试连通性" disabled={pingPending} onClick={() => onPing(target)}>
                      <i className="fa-solid fa-bolt" />
                    </button>
                    <button className="asset-icon-btn" data-tooltip="深度连通性测试" onClick={() => onDiagnostic(target)}>
                      <i className="fa-solid fa-flask-vial" />
                    </button>
                    <button className="asset-icon-btn danger" data-tooltip="删除" disabled={deletePending} onClick={() => onDelete(target)}>
                      <i className="fa-solid fa-trash-can" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
