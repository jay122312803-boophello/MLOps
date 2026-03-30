import type { TestSuite } from '../../types/eval'

type SuiteListSectionProps = {
  filteredSuites: TestSuite[]
  onEnterSuite: (suiteId: string) => void
  onEditSuite: (suite: TestSuite) => void
  onDeleteSuite: (suiteId: string) => void
}

export function SuiteListSection({ filteredSuites, onEnterSuite, onEditSuite, onDeleteSuite }: SuiteListSectionProps) {
  return (
    <div className="asset-table-wrap table-scroll" style={{ marginTop: 16 }}>
      <table className="asset-table">
        <thead>
          <tr>
            <th style={{ width: '30%' }}>名称</th>
            <th style={{ width: '15%' }}>文档数</th>
            <th style={{ width: '15%' }}>QA 数量</th>
            <th style={{ width: '20%' }}>创建时间</th>
            <th style={{ width: '20%' }}>操作</th>
          </tr>
        </thead>
        <tbody>
          {filteredSuites.map((suite) => (
            <tr key={suite.id}>
              <td style={{ fontWeight: 600, color: '#0f172a' }}>{suite.name}</td>
              <td style={{ color: '#64748b' }}>{suite.doc_count ?? 0}</td>
              <td style={{ color: '#64748b' }}>{suite.qa_count ?? 0}</td>
              <td style={{ color: '#64748b' }}>{suite.created_at ? new Date(suite.created_at).toLocaleString() : '-'}</td>
              <td>
                <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                  <button className="asset-icon-btn primary" data-tooltip="进入详情" onClick={() => onEnterSuite(suite.id)}>
                    <i className="fa-solid fa-arrow-right-to-bracket" />
                  </button>
                  <button className="asset-icon-btn" data-tooltip="编辑" onClick={() => onEditSuite(suite)}>
                    <i className="fa-solid fa-pen-to-square" />
                  </button>
                  <button className="asset-icon-btn danger" data-tooltip="删除" onClick={() => onDeleteSuite(suite.id)}>
                    <i className="fa-solid fa-trash-can" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
          {filteredSuites.length === 0 ? (
            <tr>
              <td colSpan={5} style={{ textAlign: 'center', color: '#94a3b8', padding: '40px 0' }}>
                暂无测试集
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  )
}
