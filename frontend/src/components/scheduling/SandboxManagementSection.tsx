import { UiSelect } from '../UiSelect'
import { SearchInput } from '../shared/SearchInput'

type SandboxManagementSectionProps = {
  sandboxes: any[]
  filteredSandboxes: any[]
  targetNameMap: Record<string, string>
  suiteNameMap: Record<string, string>
  sandboxSearchText: string
  sandboxStatusFilter: string
  setSandboxSearchText: (value: string) => void
  setSandboxStatusFilter: (value: string) => void
  syncSandboxPending: boolean
  deleteSandboxPending: boolean
  onSyncSandbox: (sandboxId: string) => void
  onDeleteSandbox: (sandboxId: string) => void
  onOpenSandboxDetail: (sandboxId: string) => void
}

export function SandboxManagementSection({
  sandboxes,
  filteredSandboxes,
  targetNameMap,
  suiteNameMap,
  sandboxSearchText,
  sandboxStatusFilter,
  setSandboxSearchText,
  setSandboxStatusFilter,
  syncSandboxPending,
  deleteSandboxPending,
  onSyncSandbox,
  onDeleteSandbox,
  onOpenSandboxDetail
}: SandboxManagementSectionProps) {
  return (
    <div className="panel-frame scheduling-panel-shell">
      <div className="asset-toolbar">
        <div className="asset-toolbar-left">
          <SearchInput
            value={sandboxSearchText}
            onChange={setSandboxSearchText}
            placeholder="搜索沙箱 ID / 目标环境..."
          />
          <UiSelect
              className="asset-filter-select"
              value={sandboxStatusFilter}
              onChange={setSandboxStatusFilter}
              options={[
                { label: '全部状态', value: 'all' },
                { label: '已就绪', value: 'ACTIVE' },
                { label: '构建中', value: 'CREATING' },
                { label: '远端丢失', value: 'REMOTE_LOST' },
                { label: '已销毁', value: 'DESTROYED' }
              ]}
              placeholder="状态过滤"
            />
        </div>
      </div>

      <div className="panel-body">
      <div className="asset-table-wrap table-scroll" style={{ marginTop: 16 }}>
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
                <td style={{ fontWeight: 600, color: '#0f172a' }}>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span>{sb.space_id}</span>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>{sb.id.substring(0, 8)}</span>
                  </div>
                </td>
                <td style={{ color: '#64748b' }}>{sb.target_name || sb.target_id}</td>
                <td style={{ color: '#64748b' }}>{sb.suite_name || sb.suite_id}</td>
                <td style={{ color: '#64748b' }}>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span>{new Date(sb.created_at).toLocaleString()}</span>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>
                      {sb.doc_count} 文件 / {sb.chunk_count} 分块
                    </span>
                  </div>
                </td>
                <td>
                  {sb.status === 'ACTIVE' ? (
                    <span className="status-badge success"><i className="status-pill-dot" /> 已就绪</span>
                  ) : sb.status === 'CREATING' ? (
                    <span className="status-badge running"><i className="status-pill-dot" /> 构建中</span>
                  ) : sb.status === 'REMOTE_LOST' ? (
                    <span className="status-badge failed"><i className="status-pill-dot" /> 远端丢失</span>
                  ) : (
                    <span className="status-badge pending"><i className="status-pill-dot" /> 已销毁</span>
                  )}
                </td>
                <td>
                  <div className="row-actions">
                    <button
                      className="asset-icon-btn primary"
                      data-tooltip="同步远端状态"
                      disabled={syncSandboxPending || sb.status === 'DESTROYED'}
                      onClick={() => onSyncSandbox(sb.id)}
                    >
                      <i className="fa-solid fa-rotate" />
                    </button>
                    <button className="asset-icon-btn primary" data-tooltip="查看详情" onClick={() => onOpenSandboxDetail(sb.id)}>
                      <i className="fa-solid fa-eye" />
                    </button>
                    <button
                      className="asset-icon-btn danger"
                      data-tooltip="强制销毁"
                      disabled={sb.status === 'DESTROYED' || deleteSandboxPending}
                      onClick={() => onDeleteSandbox(sb.id)}
                    >
                      <i className="fa-solid fa-trash-can" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {sandboxes.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>暂无沙箱数据</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      </div>
    </div>
  )
}
