import { useEffect, useMemo, useRef, useState } from 'react'
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { GoldenQA, TargetConfig, TestSuite } from '../types/eval'
import { UiSelect } from '../components/UiSelect'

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
  const [assetSearchText, setAssetSearchText] = useState('')
  const [suiteFilterMode, setSuiteFilterMode] = useState('all')
  const [targetFilterMode, setTargetFilterMode] = useState('all')
  const [copiedTargetId, setCopiedTargetId] = useState('')
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [qaPage, setQaPage] = useState(1)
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
  const filteredSuites = useMemo(() => {
    const keyword = assetSearchText.trim().toLowerCase()
    return suites.filter((suite) => {
      const matchSearch = !keyword || `${suite.name} ${suite.description || ''}`.toLowerCase().includes(keyword)
      if (!matchSearch) return false
      if (suiteFilterMode === 'with_description') return !!suite.description?.trim()
      if (suiteFilterMode === 'without_description') return !suite.description?.trim()
      return true
    })
  }, [suites, assetSearchText, suiteFilterMode])
  const filteredTargets = useMemo(() => {
    const keyword = assetSearchText.trim().toLowerCase()
    return targets.filter((target) => {
      const matchSearch = !keyword || `${target.name} ${target.api_url}`.toLowerCase().includes(keyword)
      if (!matchSearch) return false
      if (targetFilterMode === 'configured') return !!target.auth_token
      if (targetFilterMode === 'not_configured') return !target.auth_token
      return true
    })
  }, [targets, assetSearchText, targetFilterMode])
  const filteredQas = useMemo(() => {
    const keyword = qaSearchText.trim().toLowerCase()
    if (!keyword) return qaRows
    return qaRows.filter((qa) => qa.query.toLowerCase().includes(keyword))
  }, [qaRows, qaSearchText])
  const qaPageSize = 10
  const qaTotal = filteredQas.length
  const qaTotalPages = Math.max(1, Math.ceil(qaTotal / qaPageSize))
  const qaPageRows = useMemo(() => {
    const start = (qaPage - 1) * qaPageSize
    return filteredQas.slice(start, start + qaPageSize)
  }, [filteredQas, qaPage])

  useEffect(() => {
    setQaPage(1)
  }, [qaSearchText, currentSuiteId])

  useEffect(() => {
    if (qaPage > qaTotalPages) {
      setQaPage(qaTotalPages)
    }
  }, [qaPage, qaTotalPages])

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message })
    setTimeout(() => setToast(null), 1600)
  }

  return (
    <div className="panel-canvas">
      <div className="panel-frame">
        {!(assetSection === '测试集' && currentSuiteId) ? (
          <div className="asset-toolbar">
            <div className="asset-toolbar-left">
              <div className="search-box asset-search-box">
                <i className="fa-solid fa-magnifying-glass" />
                <input
                  className="search-input"
                  style={{ border: 0, outline: 'none', width: '100%', background: 'transparent' }}
                  placeholder={assetSection === '测试集' ? '搜索测试集名称/描述' : '搜索目标环境/API URL'}
                  value={assetSearchText}
                  onChange={(e) => setAssetSearchText(e.target.value)}
                />
              </div>
              {assetSection === '测试集' ? (
                <UiSelect
                  value={suiteFilterMode}
                  onChange={setSuiteFilterMode}
                  className="asset-filter-select"
                  options={[
                    { value: 'all', label: '全部测试集' },
                    { value: 'with_description', label: '仅含描述' },
                    { value: 'without_description', label: '仅无描述' }
                  ]}
                />
              ) : (
                <UiSelect
                  value={targetFilterMode}
                  onChange={setTargetFilterMode}
                  className="asset-filter-select"
                  options={[
                    { value: 'all', label: '全部状态' },
                    { value: 'configured', label: 'Token 已配置' },
                    { value: 'not_configured', label: 'Token 未配置' }
                  ]}
                />
              )}
            </div>
            <div className="asset-toolbar-right">
              {assetSection === '测试集' ? (
                <button className="btn btn-primary" onClick={() => setShowSuiteDrawer(true)}>
                  <i className="fa-solid fa-plus" />
                  创建新实例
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
                  创建新实例
                </button>
              )}
            </div>
          </div>
        ) : null}

        <div className="panel-body">
          {assetSection === '测试集' ? (
            currentSuiteId ? (
              <div className="asset-suite-detail">
                <div className="page-head asset-detail-head" style={{ marginBottom: 10 }}>
                  <div className="page-head-left">
                    <div className="page-title-row">
                      <button
                        className="btn btn-ghost btn-sm asset-back-btn"
                        onClick={() => {
                          setCurrentSuiteId('')
                          onSelectedSuiteIdChange('')
                        }}
                      >
                        <i className="fa-solid fa-arrow-left" />
                      </button>
                      <h2
                        style={{ margin: 0, fontSize: 18 }}
                        title={currentSuite?.description || '暂无描述'}
                      >
                        {currentSuite?.name || '测试集详情'}
                      </h2>
                    </div>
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
                    <button className="btn btn-primary asset-action-btn" onClick={() => uploadInputRef.current?.click()}>
                      <i className="fa-solid fa-file-arrow-up" />
                      批量导入 Excel/CSV
                    </button>
                    <button
                      className="btn btn-outline asset-action-btn"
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
                <div className="asset-qa-table-zone">
                  <div className="asset-table-wrap table-scroll">
                    <table className="asset-table">
                      <thead>
                        <tr>
                          <th style={{ width: '10%' }}>序号</th>
                          <th style={{ width: '40%' }}>Query</th>
                          <th style={{ width: '40%' }}>标准答案</th>
                          <th style={{ width: '10%' }}>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {qaPageRows.map((qa, index) => (
                          <tr key={qa.id}>
                            <td style={{ fontWeight: 600 }}>
                              {(qaPage - 1) * qaPageSize + index + 1}/{qaTotal}
                            </td>
                            <td style={{ fontWeight: 600, color: '#0f172a' }}>{qa.query}</td>
                            <td style={{ color: '#64748b' }}>{qa.expected_answer}</td>
                            <td>
                              <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                                <button
                                  className="asset-icon-btn primary"
                                  data-tooltip="编辑"
                                  onClick={() => {
                                    setEditingQa(qa)
                                    setQaQuery(qa.query)
                                    setQaAnswer(qa.expected_answer)
                                    setShowQaModal(true)
                                  }}
                                >
                                  <i className="fa-solid fa-pen-to-square" />
                                </button>
                                <button
                                  className="asset-icon-btn danger"
                                  data-tooltip="删除"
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
              </div>
            ) : (
              <div className="grid-servers">
                {filteredSuites.map((suite) => (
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
                      <span title={suite.description || '暂无描述'}>{suite.name}</span>
                    </div>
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
              <div className="asset-table-wrap table-scroll">
                <table className="asset-table">
                  <thead>
                    <tr>
                      <th style={{ width: '20%' }}>名称</th>
                      <th style={{ width: '35%' }}>API URL</th>
                      <th style={{ width: '15%' }}>Token</th>
                      <th style={{ width: '15%' }}>Schema 字段数</th>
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
                            <button
                              className="asset-icon-btn"
                              style={{ width: 24, height: 24, fontSize: 12 }}
                              data-tooltip="复制"
                              onClick={async () => {
                                await navigator.clipboard.writeText(target.api_url)
                                setCopiedTargetId(target.id)
                                setTimeout(() => setCopiedTargetId(''), 1200)
                              }}
                            >
                              <i className={copiedTargetId === target.id ? "fa-solid fa-check" : "fa-regular fa-copy"} />
                            </button>
                          </div>
                        </td>
                        <td>
                          <span className={target.auth_token ? 'status-text success' : 'status-text pending'}>
                            <i className={target.auth_token ? "fa-solid fa-shield-halved" : "fa-solid fa-shield"} />
                            {target.auth_token ? '已配置' : '未配置'}
                          </span>
                        </td>
                        <td style={{ color: '#64748b' }}>{Object.keys(target.schema_mapping || {}).length}</td>
                        <td>
                          <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                            <button
                              className="asset-icon-btn primary"
                              data-tooltip="编辑"
                              onClick={() => {
                                setEditingTargetId(target.id)
                                setTargetName(target.name)
                                setTargetApiUrl(target.api_url)
                                setTargetToken(target.auth_token || '')
                                setMappingText(JSON.stringify(target.schema_mapping || {}, null, 2))
                                setShowTargetDrawer(true)
                              }}
                            >
                              <i className="fa-solid fa-pen-to-square" />
                            </button>
                            <button
                              className="asset-icon-btn warning"
                              data-tooltip="测试连通性"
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
                              className="asset-icon-btn danger"
                              data-tooltip="删除"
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
