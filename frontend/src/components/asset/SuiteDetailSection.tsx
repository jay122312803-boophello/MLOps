import type { GoldenQA, TestSuite } from '../../types/eval'

type SuiteDetailSectionProps = {
  currentSuite: TestSuite | undefined
  suiteActiveTab: 'docs' | 'qa'
  setSuiteActiveTab: (tab: 'docs' | 'qa') => void
  isImporting: boolean
  uploadInputClick: () => void
  docRows: any[]
  qaSearchText: string
  setQaSearchText: (value: string) => void
  qaPageRows: GoldenQA[]
  qaPage: number
  qaPageSize: number
  qaTotal: number
  qaTotalPages: number
  setQaPage: (updater: (v: number) => number) => void
  deleteGoldenQaPending: boolean
  onBack: () => void
  onDeleteDoc: (docId: string) => void
  onOpenCreateQa: () => void
  onOpenEditQa: (qa: GoldenQA) => void
  onDeleteQa: (qa: GoldenQA) => void
}

export function SuiteDetailSection({
  currentSuite,
  suiteActiveTab,
  setSuiteActiveTab,
  isImporting,
  uploadInputClick,
  docRows,
  qaSearchText,
  setQaSearchText,
  qaPageRows,
  qaPage,
  qaPageSize,
  qaTotal,
  qaTotalPages,
  setQaPage,
  deleteGoldenQaPending,
  onBack,
  onDeleteDoc,
  onOpenCreateQa,
  onOpenEditQa,
  onDeleteQa
}: SuiteDetailSectionProps) {
  return (
    <div className="asset-suite-detail">
      <div className="page-head asset-detail-head" style={{ marginBottom: 10 }}>
        <div className="page-head-left">
          <div className="page-title-row">
            <button className="btn btn-ghost btn-sm asset-back-btn" onClick={onBack}>
              <i className="fa-solid fa-arrow-left" />
            </button>
            <h2 style={{ margin: 0, fontSize: 18 }} title={currentSuite?.description || '暂无描述'}>
              {currentSuite?.name || '测试集详情'}
            </h2>
          </div>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: 16 }}>
        <button className={`tab ${suiteActiveTab === 'docs' ? 'active' : ''}`} onClick={() => setSuiteActiveTab('docs')}>
          <i className="fa-regular fa-file-lines" style={{ marginRight: 6 }} />
          测试文档
        </button>
        <button className={`tab ${suiteActiveTab === 'qa' ? 'active' : ''}`} onClick={() => setSuiteActiveTab('qa')}>
          <i className="fa-regular fa-comments" style={{ marginRight: 6 }} />
          黄金问答对
        </button>
      </div>

      {suiteActiveTab === 'docs' ? (
        <div className="asset-docs-zone" style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
          <div
            style={{
              border: '1px dashed var(--border)',
              borderRadius: 12,
              padding: 40,
              textAlign: 'center',
              color: 'var(--text-sub)',
              background: 'rgba(248,250,252,0.5)',
              cursor: isImporting ? 'not-allowed' : 'pointer',
              opacity: isImporting ? 0.6 : 1
            }}
            onClick={() => !isImporting && uploadInputClick()}
          >
            {isImporting ? (
              <>
                <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: 32, marginBottom: 12, color: 'var(--primary)' }} />
                <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>文件上传解析中...</div>
              </>
            ) : (
              <>
                <i className="fa-solid fa-cloud-arrow-up" style={{ fontSize: 32, marginBottom: 12, color: 'var(--primary)' }} />
                <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>点击或拖拽文件到此处上传</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>支持 PDF, Word, TXT 等格式</div>
              </>
            )}
          </div>
          <div className="asset-table-wrap table-scroll" style={{ flex: 1 }}>
            <table className="asset-table">
              <thead>
                <tr>
                  <th style={{ width: '40%' }}>文件名</th>
                  <th style={{ width: '20%' }}>大小</th>
                  <th style={{ width: '20%' }}>上传时间</th>
                  <th style={{ width: '20%' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {docRows.map((doc: any) => (
                  <tr key={doc.id}>
                    <td style={{ fontWeight: 600, color: '#0f172a' }}>{doc.filename}</td>
                    <td style={{ color: '#64748b' }}>{doc.size}</td>
                    <td style={{ color: '#64748b' }}>{new Date(doc.uploaded_at).toLocaleString()}</td>
                    <td>
                      <button className="asset-icon-btn danger" data-tooltip="删除" onClick={() => onDeleteDoc(doc.id)}>
                        <i className="fa-solid fa-trash-can" />
                      </button>
                    </td>
                  </tr>
                ))}
                {docRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-sub)', padding: 40 }}>
                      暂无上传文档
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="asset-detail-toolbar">
            <div className="search-box asset-search-box">
              <i className="fa-solid fa-magnifying-glass" />
              <input
                className="search-input"
                style={{ border: 0, outline: 'none', width: '100%', background: 'transparent' }}
                placeholder="搜索 Query..."
                value={qaSearchText}
                onChange={(e) => setQaSearchText(e.target.value)}
              />
            </div>
            <div className="asset-inline-actions">
              <button className="btn btn-primary asset-action-btn" onClick={uploadInputClick} disabled={isImporting}>
                {isImporting ? <i className="fa-solid fa-spinner fa-spin" /> : <i className="fa-solid fa-file-arrow-up" />}
                {isImporting ? '导入中...' : '批量导入 Excel/CSV'}
              </button>
              <button className="btn btn-outline asset-action-btn" onClick={onOpenCreateQa}>
                <i className="fa-solid fa-plus" />
                单条添加
              </button>
            </div>
          </div>
          <div className="asset-qa-table-zone">
            <div className="asset-table-wrap table-scroll">
              <table className="asset-table">
                <thead>
                  <tr>
                    <th style={{ width: '8%' }}>序号</th>
                    <th style={{ width: '25%' }}>Query</th>
                    <th style={{ width: '27%' }}>标准参考 (Reference Context)</th>
                    <th style={{ width: '30%' }}>标准答案</th>
                    <th style={{ width: '10%' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {qaPageRows.map((qa, index) => (
                    <tr key={qa.id}>
                      <td style={{ fontWeight: 600 }}>{(qaPage - 1) * qaPageSize + index + 1}/{qaTotal}</td>
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>{qa.query}</td>
                      <td style={{ color: '#64748b' }}>
                        <div
                          style={{ maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: qa.reference_context ? 'help' : 'default' }}
                          title={qa.reference_context || ''}
                        >
                          {qa.reference_context || <span style={{ color: '#cbd5e1', fontStyle: 'italic' }}>未配置</span>}
                        </div>
                      </td>
                      <td style={{ color: '#64748b' }}>{qa.expected_answer}</td>
                      <td>
                        <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                          <button className="asset-icon-btn primary" data-tooltip="编辑" onClick={() => onOpenEditQa(qa)}>
                            <i className="fa-solid fa-pen-to-square" />
                          </button>
                          <button className="asset-icon-btn danger" data-tooltip="删除" disabled={deleteGoldenQaPending} onClick={() => onDeleteQa(qa)}>
                            <i className="fa-solid fa-trash-can" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="panel-pager">
              <span>共 {qaTotal} 条</span>
              <div className="panel-pager-right">
                <button className="btn btn-ghost btn-sm" disabled={qaPage <= 1} onClick={() => setQaPage((v) => Math.max(1, v - 1))}>
                  <i className="fa-solid fa-chevron-left" />
                </button>
                <span className="panel-page-num">{qaPage}/{qaTotalPages}</span>
                <button className="btn btn-ghost btn-sm" disabled={qaPage >= qaTotalPages} onClick={() => setQaPage((v) => Math.min(qaTotalPages, v + 1))}>
                  <i className="fa-solid fa-chevron-right" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
