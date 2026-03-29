import { useMemo, useRef, useState } from 'react'
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { GoldenQA, TargetConfig, TestSuite } from '../types/eval'

type AssetCenterProps = {
  suites: TestSuite[]
  targets: TargetConfig[]
  createSuite: UseMutationResult<TestSuite, Error, { name: string; description?: string }, unknown>
  createTarget: UseMutationResult<TargetConfig, Error, { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  createGoldenQa: UseMutationResult<GoldenQA, Error, { suite_id: string; query: string; expected_answer: string }, unknown>
  updateGoldenQa: UseMutationResult<GoldenQA, Error, { qa_id: string; suite_id: string; query: string; expected_answer: string }, unknown>
  deleteGoldenQa: UseMutationResult<{ ok: boolean }, Error, { qa_id: string; suite_id: string }, unknown>
  updateTarget: UseMutationResult<TargetConfig, Error, { target_id: string; name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  deleteTarget: UseMutationResult<{ ok: boolean }, Error, { target_id: string }, unknown>
  pingTarget: UseMutationResult<{ ok: boolean; status_code: number }, Error, { target_id: string }, unknown>
  suiteQasQuery: UseQueryResult<GoldenQA[], Error>
  assetSection: '测试集' | '目标环境'
  onSelectedSuiteIdChange: (value: string) => void
}

export function AssetCenter({
  suites,
  targets,
  createSuite,
  createTarget,
  createGoldenQa,
  updateGoldenQa,
  deleteGoldenQa,
  updateTarget,
  deleteTarget,
  pingTarget,
  suiteQasQuery,
  assetSection,
  onSelectedSuiteIdChange
}: AssetCenterProps) {
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const [showSuiteDrawer, setShowSuiteDrawer] = useState(false)
  const [showTargetDrawer, setShowTargetDrawer] = useState(false)
  const [showQaModal, setShowQaModal] = useState(false)
  const [editingQa, setEditingQa] = useState<GoldenQA | null>(null)
  const [editingTargetId, setEditingTargetId] = useState('')
  const [currentSuiteId, setCurrentSuiteId] = useState('')
  const [qaSearchText, setQaSearchText] = useState('')
  const [copiedTargetId, setCopiedTargetId] = useState('')
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [suiteName, setSuiteName] = useState('Phase1 混淆测试集')
  const [suiteDescription, setSuiteDescription] = useState('用于评估高混淆知识库的基准测试集')
  const [suiteUploadFiles, setSuiteUploadFiles] = useState('')
  const [qaQuery, setQaQuery] = useState('')
  const [qaAnswer, setQaAnswer] = useState('')
  const [targetName, setTargetName] = useState('RAG 容器直连')
  const [targetApiUrl, setTargetApiUrl] = useState('http://mock-rag.local/api')
  const [targetToken, setTargetToken] = useState('')
  const [mappingText, setMappingText] = useState('{\n  "answer_path": "$.answer",\n  "chunks_path": "$.chunks[*]"\n}')

  const mappingError = useMemo(() => {
    try {
      JSON.parse(mappingText)
      return ''
    } catch {
      return 'Schema Mapping 必须是有效的 JSON'
    }
  }, [mappingText])

  const currentSuite = useMemo(() => suites.find((item) => item.id === currentSuiteId), [suites, currentSuiteId])
  const qaRows = suiteQasQuery.data || []
  const filteredQas = useMemo(() => {
    const keyword = qaSearchText.trim().toLowerCase()
    if (!keyword) return qaRows
    return qaRows.filter((qa) => qa.query.toLowerCase().includes(keyword))
  }, [qaRows, qaSearchText])

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message })
    setTimeout(() => setToast(null), 1600)
  }

  return (
    <div className="panel-canvas">
      <div className="panel-frame">
        <div className="page-head">
          <div className="page-head-left">
            <div className="page-title-row">
              <h1 className="page-title">资产中心</h1>
            </div>
            <div style={{ color: 'var(--text-sub)', fontSize: 14 }}>维护测试资产与目标系统配置，采用列表 + 抽屉的流畅操作方式</div>
          </div>
          <div className="page-actions">
            {assetSection === '测试集' ? (
              <button className="btn btn-primary" onClick={() => setShowSuiteDrawer(true)}>
                <i className="fa-solid fa-plus" />
                新建测试集
              </button>
            ) : (
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditingTargetId('')
                  setTargetName('RAG 容器直连')
                  setTargetApiUrl('http://mock-rag.local/api')
                  setTargetToken('')
                  setMappingText('{\n  "answer_path": "$.answer",\n  "chunks_path": "$.chunks[*]"\n}')
                  setShowTargetDrawer(true)
                }}
              >
                <i className="fa-solid fa-plus" />
                新建目标环境
              </button>
            )}
          </div>
        </div>

        <div className="panel-body">
          {assetSection === '测试集' ? (
            currentSuiteId ? (
              <div className="asset-suite-detail">
                <div className="page-head" style={{ marginBottom: 14 }}>
                  <div className="page-head-left">
                    <div className="page-title-row">
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setCurrentSuiteId('')
                          onSelectedSuiteIdChange('')
                        }}
                      >
                        <i className="fa-solid fa-arrow-left" />
                        返回列表
                      </button>
                      <h2 style={{ margin: 0, fontSize: 18 }}>{currentSuite?.name || '测试集详情'}</h2>
                    </div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 13 }}>{currentSuite?.description || '暂无描述'}</div>
                  </div>
                  <div className="page-actions asset-inline-actions">
                    <button className="btn btn-primary" onClick={() => uploadInputRef.current?.click()}>
                      <i className="fa-solid fa-file-arrow-up" />
                      批量导入 Excel/CSV
                    </button>
                    <button
                      className="btn btn-outline"
                      onClick={() => {
                        setEditingQa(null)
                        setQaQuery('')
                        setQaAnswer('')
                        setShowQaModal(true)
                      }}
                    >
                      <i className="fa-solid fa-plus" />
                      单条添加
                    </button>
                  </div>
                </div>
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    showToast('success', `已接收 ${file.name}，当前为演示模式`)
                    e.target.value = ''
                  }}
                />
                <div className="scheduling-search-row asset-search-row">
                  <div className="asset-qa-count">总数：{qaRows.length}</div>
                  <div className="scheduling-search-box">
                    <i className="fa-solid fa-magnifying-glass" />
                    <input
                      className="search-input"
                      style={{ border: 0, outline: 'none', width: '100%', background: 'transparent' }}
                      placeholder="搜索 Query..."
                      value={qaSearchText}
                      onChange={(e) => setQaSearchText(e.target.value)}
                    />
                  </div>
                </div>
                <div className="table-scroll">
                  <table className="history-dense-table scheduling-dense-table">
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left', padding: '8px 6px', width: 80 }}>序号</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px' }}>Query</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px' }}>标准答案</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px', width: 120 }}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredQas.map((qa, index) => (
                        <tr key={qa.id}>
                          <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }} className="monitor-cell-mono">
                            {index + 1}/{qaRows.length}
                          </td>
                          <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>{qa.query}</td>
                          <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)', color: 'var(--text-sub)' }}>{qa.expected_answer}</td>
                          <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>
                            <div className="row-actions">
                              <button
                                className="btn history-action-btn primary"
                                onClick={() => {
                                  setEditingQa(qa)
                                  setQaQuery(qa.query)
                                  setQaAnswer(qa.expected_answer)
                                  setShowQaModal(true)
                                }}
                              >
                                <i className="fa-solid fa-pen" />
                              </button>
                              <button
                                className="btn history-action-btn danger"
                                disabled={deleteGoldenQa.isPending}
                                onClick={() => {
                                  deleteGoldenQa.mutate(
                                    { qa_id: qa.id, suite_id: currentSuiteId },
                                    {
                                      onSuccess: () => showToast('success', 'QA 已删除'),
                                      onError: (error) => showToast('error', error.message)
                                    }
                                  )
                                }}
                              >
                                <i className="fa-solid fa-trash" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="grid-servers">
                {suites.map((suite) => (
                  <div
                    key={suite.id}
                    className="card server-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setCurrentSuiteId(suite.id)
                      onSelectedSuiteIdChange(suite.id)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setCurrentSuiteId(suite.id)
                        onSelectedSuiteIdChange(suite.id)
                      }
                    }}
                  >
                    <div className="server-icon"><i className="fa-solid fa-flask-vial" /></div>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                      <span>{suite.name}</span>
                    </div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 13, marginBottom: 8 }}>{suite.description || '暂无描述'}</div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 12 }}>
                      QA 数量：进入详情查看
                    </div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 12 }}>
                      创建时间：{suite.created_at || '-'}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="asset-target-list">
              <div className="asset-borderless-title">目标环境列表</div>
              <div className="table-scroll">
                <table className="history-dense-table scheduling-dense-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>名称</th>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>API URL</th>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>Token</th>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>Schema 字段数</th>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targets.map((target) => (
                      <tr key={target.id}>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>{target.name}</td>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }} className="monitor-cell-mono">
                          <span>{target.api_url}</span>
                          <button
                            className="copy-run-btn"
                            onClick={async () => {
                              await navigator.clipboard.writeText(target.api_url)
                              setCopiedTargetId(target.id)
                              setTimeout(() => setCopiedTargetId(''), 1200)
                            }}
                          >
                            {copiedTargetId === target.id ? '已复制' : '复制'}
                          </button>
                        </td>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>
                          <span className={target.auth_token ? 'status-badge success' : 'status-badge pending'}>
                            <span className="status-pill-dot" />
                            {target.auth_token ? '已配置' : '未配置'}
                          </span>
                        </td>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>{Object.keys(target.schema_mapping || {}).length}</td>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>
                          <div className="row-actions">
                            <button
                              className="btn history-action-btn primary"
                              onClick={() => {
                                setEditingTargetId(target.id)
                                setTargetName(target.name)
                                setTargetApiUrl(target.api_url)
                                setTargetToken(target.auth_token || '')
                                setMappingText(JSON.stringify(target.schema_mapping || {}, null, 2))
                                setShowTargetDrawer(true)
                              }}
                            >
                              <i className="fa-solid fa-pen" />
                            </button>
                            <button
                              className="btn history-action-btn warning"
                              disabled={pingTarget.isPending}
                              onClick={() => {
                                pingTarget.mutate(
                                  { target_id: target.id },
                                  {
                                    onSuccess: (res) => showToast('success', `连通成功（HTTP ${res.status_code}）`),
                                    onError: (error) => showToast('error', error.message)
                                  }
                                )
                              }}
                            >
                              <i className="fa-solid fa-bolt" />
                            </button>
                            <button
                              className="btn history-action-btn danger"
                              disabled={deleteTarget.isPending}
                              onClick={() => {
                                deleteTarget.mutate(
                                  { target_id: target.id },
                                  {
                                    onSuccess: () => showToast('success', '目标环境已删除'),
                                    onError: (error) => showToast('error', error.message)
                                  }
                                )
                              }}
                            >
                              <i className="fa-solid fa-trash" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {showSuiteDrawer ? (
        <div className="drawer-overlay" onClick={() => setShowSuiteDrawer(false)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <span>新建测试集</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowSuiteDrawer(false)}>
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="drawer-body">
              <div className="form-item">
                <label className="form-label">名称</label>
                <input className="form-input" value={suiteName} onChange={(e) => setSuiteName(e.target.value)} />
              </div>
              <div className="form-item">
                <label className="form-label">描述</label>
                <textarea className="form-input" rows={4} value={suiteDescription} onChange={(e) => setSuiteDescription(e.target.value)} />
              </div>
              <div className="form-item">
                <label className="form-label">文档上传（预留）</label>
                <input className="form-input" value={suiteUploadFiles} onChange={(e) => setSuiteUploadFiles(e.target.value)} placeholder="示例：confuse_a.pdf, confuse_b.pdf" />
              </div>
            </div>
            <div className="drawer-footer">
              <button className="btn btn-outline" onClick={() => setShowSuiteDrawer(false)}>取消</button>
              <button
                className="btn btn-primary"
                disabled={!suiteName.trim() || createSuite.isPending}
                onClick={() => {
                  createSuite.mutate(
                    { name: suiteName, description: suiteDescription },
                    {
                      onSuccess: (suite) => {
                        onSelectedSuiteIdChange(suite.id)
                        setShowSuiteDrawer(false)
                      }
                    }
                  )
                }}
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showTargetDrawer ? (
        <div
          className="drawer-overlay"
          onClick={() => {
            setShowTargetDrawer(false)
            setEditingTargetId('')
          }}
        >
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <span>{editingTargetId ? '编辑目标环境' : '新建目标环境'}</span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setShowTargetDrawer(false)
                  setEditingTargetId('')
                }}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="drawer-body">
              <div className="form-item">
                <label className="form-label">Target 名称</label>
                <input className="form-input" value={targetName} onChange={(e) => setTargetName(e.target.value)} />
              </div>
              <div className="form-item">
                <label className="form-label">API URL</label>
                <input className="form-input" value={targetApiUrl} onChange={(e) => setTargetApiUrl(e.target.value)} />
              </div>
              <div className="form-item">
                <label className="form-label">Token</label>
                <input className="form-input" value={targetToken} onChange={(e) => setTargetToken(e.target.value)} />
              </div>
              <div className="form-item">
                <label className="form-label">Schema Mapping JSON</label>
                <textarea className="form-input code-textarea" rows={8} value={mappingText} onChange={(e) => setMappingText(e.target.value)} />
                {mappingError ? <div className="form-alert">{mappingError}</div> : null}
              </div>
            </div>
            <div className="drawer-footer">
              <button
                className="btn btn-outline"
                onClick={() => {
                  setShowTargetDrawer(false)
                  setEditingTargetId('')
                }}
              >
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={!targetName.trim() || !targetApiUrl.trim() || !!mappingError || createTarget.isPending || updateTarget.isPending}
                onClick={() => {
                  const payload = {
                    name: targetName,
                    api_url: targetApiUrl,
                    auth_token: targetToken || undefined,
                    schema_mapping: JSON.parse(mappingText)
                  }
                  if (editingTargetId) {
                    updateTarget.mutate(
                      { target_id: editingTargetId, ...payload },
                      {
                        onSuccess: () => {
                          setShowTargetDrawer(false)
                          setEditingTargetId('')
                          showToast('success', '目标环境已更新')
                        },
                        onError: (error) => showToast('error', error.message)
                      }
                    )
                    return
                  }
                  createTarget.mutate(payload, {
                    onSuccess: () => {
                      setShowTargetDrawer(false)
                      showToast('success', '目标环境已创建')
                    },
                    onError: (error) => showToast('error', error.message)
                  })
                }}
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {showQaModal ? (
        <div className="modal-overlay" onClick={() => setShowQaModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>{editingQa ? '编辑 QA' : '单条添加 QA'}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowQaModal(false)}>
                <i className="fa-solid fa-xmark" />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-item">
                <label className="form-label">Query</label>
                <input className="form-input" value={qaQuery} onChange={(e) => setQaQuery(e.target.value)} />
              </div>
              <div className="form-item">
                <label className="form-label">标准答案</label>
                <textarea className="form-input" rows={5} value={qaAnswer} onChange={(e) => setQaAnswer(e.target.value)} />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline" onClick={() => setShowQaModal(false)}>取消</button>
              <button
                className="btn btn-primary"
                disabled={!qaQuery.trim() || !qaAnswer.trim() || createGoldenQa.isPending || updateGoldenQa.isPending}
                onClick={() => {
                  if (editingQa) {
                    updateGoldenQa.mutate(
                      { qa_id: editingQa.id, suite_id: currentSuiteId, query: qaQuery, expected_answer: qaAnswer },
                      {
                        onSuccess: () => {
                          setShowQaModal(false)
                          setEditingQa(null)
                          showToast('success', 'QA 已更新')
                        },
                        onError: (error) => showToast('error', error.message)
                      }
                    )
                    return
                  }
                  createGoldenQa.mutate(
                    { suite_id: currentSuiteId, query: qaQuery, expected_answer: qaAnswer },
                    {
                      onSuccess: () => {
                        setShowQaModal(false)
                        setQaQuery('')
                        setQaAnswer('')
                        showToast('success', 'QA 已添加')
                      },
                      onError: (error) => showToast('error', error.message)
                    }
                  )
                }}
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {toast ? (
        <div className={`toast ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}>
          <i className={`fa-solid ${toast.type === 'success' ? 'fa-circle-check' : 'fa-circle-exclamation'}`} />
          <span>{toast.message}</span>
        </div>
      ) : null}
    </div>
  )
}
