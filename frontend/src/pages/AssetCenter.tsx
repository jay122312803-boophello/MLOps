import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { GoldenQA, TargetConfig, TestSuite } from '../types/eval'
import { UiSelect } from '../components/UiSelect'

type AssetCenterProps = {
  suites: TestSuite[]
  targets: TargetConfig[]
  createSuite: UseMutationResult<TestSuite, Error, { name: string; description?: string }, unknown>
  createTarget: UseMutationResult<TargetConfig, Error, { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  createGoldenQa: UseMutationResult<GoldenQA, Error, { suite_id: string; query: string; expected_answer: string; reference_context?: string }, unknown>
  updateGoldenQa: UseMutationResult<GoldenQA, Error, { qa_id: string; suite_id: string; query: string; expected_answer: string; reference_context?: string }, unknown>
  deleteGoldenQa: UseMutationResult<{ ok: boolean }, Error, { qa_id: string; suite_id: string }, unknown>
  updateTarget: UseMutationResult<TargetConfig, Error, { target_id: string; name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  deleteTarget: UseMutationResult<{ ok: boolean }, Error, { target_id: string }, unknown>
  pingTarget: UseMutationResult<{ ok: boolean; status_code: number }, Error, { target_id: string }, unknown>
  suiteQasQuery: UseQueryResult<GoldenQA[], Error>
  suiteDocsQuery: UseQueryResult<any[], Error>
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
  suiteDocsQuery,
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
  const [suiteActiveTab, setSuiteActiveTab] = useState<'docs' | 'qa'>('qa')
  const [copiedTargetId, setCopiedTargetId] = useState('')
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [qaPage, setQaPage] = useState(1)
  const [suiteName, setSuiteName] = useState('Phase1 混淆测试集')
  const [suiteDescription, setSuiteDescription] = useState('用于评估高混淆知识库的基准测试集')
  const [suiteUploadFiles, setSuiteUploadFiles] = useState('')
  const [qaQuery, setQaQuery] = useState('')
  const [qaAnswer, setQaAnswer] = useState('')
  const [qaReferenceContext, setQaReferenceContext] = useState('')
  const [targetName, setTargetName] = useState('')
  const [targetApiUrl, setTargetApiUrl] = useState('')
  const [targetToken, setTargetToken] = useState('')
  const [apiCreateSandbox, setApiCreateSandbox] = useState('/sandbox/create')
  const [apiUploadFile, setApiUploadFile] = useState('/sandbox/upload')
  const [apiQuery, setApiQuery] = useState('/sandbox/query')
  const [apiCleanup, setApiCleanup] = useState('/sandbox/cleanup')
  const [apiQueryReq, setApiQueryReq] = useState('payload.question')
  const [apiQueryResAns, setApiQueryResAns] = useState('$.data.answer')
  const [apiQueryResCtx, setApiQueryResCtx] = useState('$.data.contexts[*].content')
  const [apiUploadField, setApiUploadField] = useState('file')
  const [apiUploadKbLoc, setApiUploadKbLoc] = useState('Body')
  const [apiUploadKbField, setApiUploadKbField] = useState('kb_id')

  const [useCreateSandboxToken, setUseCreateSandboxToken] = useState(false)
  const [apiCreateSandboxToken, setApiCreateSandboxToken] = useState('')
  const [useUploadFileToken, setUseUploadFileToken] = useState(false)
  const [apiUploadFileToken, setApiUploadFileToken] = useState('')
  const [useQueryToken, setUseQueryToken] = useState(false)
  const [apiQueryToken, setApiQueryToken] = useState('')
  const [useCleanupToken, setUseCleanupToken] = useState(false)
  const [apiCleanupToken, setApiCleanupToken] = useState('')

  const [expandedMapping, setExpandedMapping] = useState<string | null>(null)

  const buildFinalUrl = (baseUrl: string, route: string) => {
    if (!route) return ''
    if (route.startsWith('http://') || route.startsWith('https://')) {
      return route
    }
    const cleanBase = (baseUrl || '').replace(/\/+$/, '')
    const cleanRoute = route.replace(/^\/+/, '')
    if (!cleanBase) return `/${cleanRoute}`
    return `${cleanBase}/${cleanRoute}`
  }

  const currentSuite = useMemo(() => suites.find((item) => item.id === currentSuiteId), [suites, currentSuiteId])
  const qaRows = suiteQasQuery.data || []
  const docRows = suiteDocsQuery.data || []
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

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsImporting(true)
    setTimeout(() => {
      setIsImporting(false)
      if (uploadInputRef.current) uploadInputRef.current.value = ''
      showToast('success', `成功导入 ${suiteActiveTab === 'docs' ? '1 份测试文档' : '20 条黄金问答对'}`)
    }, 1500)
  }

  return (
    <div className="panel-canvas">
      <div className="panel-frame">
        <input 
          type="file" 
          ref={uploadInputRef} 
          style={{ display: 'none' }} 
          accept={suiteActiveTab === 'docs' ? '.pdf,.doc,.docx,.txt' : '.xlsx,.xls,.csv'} 
          onChange={handleFileUpload} 
        />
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
                  新建测试集
                </button>
              ) : (
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setEditingTargetId('')
                    setTargetName('')
                    setTargetApiUrl('')
                    setTargetToken('')
                    setApiCreateSandbox('/sandbox/create')
                    setApiUploadFile('/sandbox/upload')
                    setApiQuery('/sandbox/query')
                    setApiCleanup('/sandbox/cleanup')
                    setUseCreateSandboxToken(false)
                    setApiCreateSandboxToken('')
                    setUseUploadFileToken(false)
                    setApiUploadFileToken('')
                    setUseQueryToken(false)
                    setApiQueryToken('')
                    setUseCleanupToken(false)
                    setApiCleanupToken('')
                    setShowTargetDrawer(true)
                  }}
                >
                  <i className="fa-solid fa-plus" />
                  新建目标环境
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
                      onClick={() => !isImporting && uploadInputRef.current?.click()}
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
                                <button className="asset-icon-btn danger" data-tooltip="删除" onClick={() => showToast('success', '演示: 文档已删除')}>
                                  <i className="fa-solid fa-trash-can" />
                                </button>
                              </td>
                            </tr>
                          ))}
                          {docRows.length === 0 && (
                            <tr>
                              <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-sub)', padding: 40 }}>
                                暂无上传文档
                              </td>
                            </tr>
                          )}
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
                        <button className="btn btn-primary asset-action-btn" onClick={() => uploadInputRef.current?.click()} disabled={isImporting}>
                          {isImporting ? <i className="fa-solid fa-spinner fa-spin" /> : <i className="fa-solid fa-file-arrow-up" />}
                          {isImporting ? '导入中...' : '批量导入 Excel/CSV'}
                        </button>
                        <button
                          className="btn btn-outline asset-action-btn"
                          onClick={() => {
                            setEditingQa(null)
                            setQaQuery('')
                            setQaAnswer('')
                            setQaReferenceContext('')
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
                                <td style={{ fontWeight: 600 }}>
                                  {(qaPage - 1) * qaPageSize + index + 1}/{qaTotal}
                                </td>
                                <td style={{ fontWeight: 600, color: '#0f172a' }}>{qa.query}</td>
                                <td style={{ color: '#64748b' }}>
                                  <div style={{
                                    maxWidth: 200,
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    cursor: qa.reference_context ? 'help' : 'default'
                                  }} title={qa.reference_context || ''}>
                                    {qa.reference_context || <span style={{ color: '#cbd5e1', fontStyle: 'italic' }}>未配置</span>}
                                  </div>
                                </td>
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
                                        setQaReferenceContext(qa.reference_context || '')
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
                  </>
                )}
              </div>
            ) : (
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
                          <td style={{ color: '#64748b' }}>0</td>
                          <td style={{ color: '#64748b' }}>0</td>
                          <td style={{ color: '#64748b' }}>{suite.created_at ? new Date(suite.created_at).toLocaleString() : '-'}</td>
                          <td>
                          <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                            <button
                              className="asset-icon-btn primary"
                              data-tooltip="进入详情"
                              onClick={() => {
                                setCurrentSuiteId(suite.id)
                                onSelectedSuiteIdChange(suite.id)
                              }}
                            >
                              <i className="fa-solid fa-arrow-right-to-bracket" />
                            </button>
                            <button
                              className="asset-icon-btn danger"
                              data-tooltip="删除"
                              onClick={() => {
                                alert('演示: 删除测试集')
                              }}
                            >
                              <i className="fa-solid fa-trash-can" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredSuites.length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', color: '#94a3b8', padding: '40px 0' }}>
                          暂无测试集
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )
          ) : (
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
                        <td>
                          {Object.keys(target.schema_mapping || {}).length >= 4 ? (
                            <span style={{ color: '#10b981', fontWeight: 600, fontSize: 13 }}>已完全映射</span>
                          ) : (
                            <span style={{ color: '#f59e0b', fontWeight: 600, fontSize: 13 }}>缺少映射配置</span>
                          )}
                        </td>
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
                                const schema = (target.schema_mapping as any) || {}
                                setApiCreateSandbox(schema.api_create_sandbox || '/sandbox/create')
                                setApiUploadFile(schema.api_upload_file || '/sandbox/upload')
                                setApiQuery(schema.api_query || '/sandbox/query')
                                setApiCleanup(schema.api_cleanup || '/sandbox/cleanup')
                                setApiQueryReq(schema.api_query_req || 'payload.question')
                                setApiQueryResAns(schema.api_query_res_ans || '$.data.answer')
                                setApiQueryResCtx(schema.api_query_res_ctx || '$.data.contexts[*].content')
                                setApiUploadField(schema.api_upload_field || 'file')
                                setApiUploadKbLoc(schema.api_upload_kb_loc || 'Body')
                                setApiUploadKbField(schema.api_upload_kb_field || 'kb_id')
                                
                                setUseCreateSandboxToken(!!schema.api_create_sandbox_token)
                                setApiCreateSandboxToken(schema.api_create_sandbox_token || '')
                                setUseUploadFileToken(!!schema.api_upload_file_token)
                                setApiUploadFileToken(schema.api_upload_file_token || '')
                                setUseQueryToken(!!schema.api_query_token)
                                setApiQueryToken(schema.api_query_token || '')
                                setUseCleanupToken(!!schema.api_cleanup_token)
                                setApiCleanupToken(schema.api_cleanup_token || '')

                                setExpandedMapping(null)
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

      {showSuiteDrawer ? createPortal(
        <div className="portal-root">
          <div className="run-drawer-mask" onClick={() => setShowSuiteDrawer(false)} />
          <aside className="run-drawer open">
            <div className="run-drawer-header">
              <div style={{ fontWeight: 800 }}>新建测试集</div>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowSuiteDrawer(false)}>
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
          </aside>
        </div>,
        document.body
      ) : null}

      {showTargetDrawer ? createPortal(
        <div className="portal-root">
          <div className="run-drawer-mask" onClick={() => { setShowTargetDrawer(false); setEditingTargetId('') }} />
          <aside className="run-drawer open">
            <div className="run-drawer-header">
              <div style={{ fontWeight: 800 }}>{editingTargetId ? '编辑目标环境' : '新建目标环境'}</div>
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
            <div className="run-drawer-body">
              <div className="form-item">
                <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>名称 (Target Name)</label>
                <input className="form-input" style={{ background: '#fff' }} value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder="例如：开发环境 RAG" />
              </div>
              <div className="form-item">
                <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>默认 Base URL (Default Base URL)</label>
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>用于未指定完整域名的子路由。</div>
                <input className="form-input" style={{ background: '#fff' }} value={targetApiUrl} onChange={(e) => setTargetApiUrl(e.target.value)} placeholder="例如：http://192.168.1.100:8000" />
              </div>
              <div className="form-item">
                <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>认证 Token (可选)</label>
                <input className="form-input" style={{ background: '#fff' }} value={targetToken} onChange={(e) => setTargetToken(e.target.value)} placeholder="Bearer Token" />
              </div>
              
              <div className="asset-borderless-title" style={{ marginTop: 24, marginBottom: 16, fontWeight: 800, fontSize: 14 }}>API 路由映射区 (Route Mapping)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="form-item" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>创建沙箱 API</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input className="form-input" style={{ background: '#fff' }} value={apiCreateSandbox} onChange={(e) => setApiCreateSandbox(e.target.value)} placeholder="输入绝对/相对路径" />
                    <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <i className="fa-solid fa-arrow-turn-down" style={{ transform: 'rotate(-90deg)' }} />
                      最终请求: <span style={{ fontFamily: 'monospace', color: '#1d4ed8' }}>{buildFinalUrl(targetApiUrl, apiCreateSandbox)}</span>
                    </div>
                    <div 
                      style={{ fontSize: 12, color: '#1d4ed8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                      onClick={() => setExpandedMapping(expandedMapping === 'create' ? null : 'create')}
                    >
                      <i className={`fa-solid fa-chevron-${expandedMapping === 'create' ? 'up' : 'down'}`} style={{ fontSize: 10 }} />
                      展开参数映射配置 (Auth Override)
                    </div>
                    {expandedMapping === 'create' && (
                      <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', marginTop: 4 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155', cursor: 'pointer', margin: 0 }}>
                          <input type="checkbox" checked={useCreateSandboxToken} onChange={(e) => setUseCreateSandboxToken(e.target.checked)} />
                          使用独立的鉴权 Token
                        </label>
                        {useCreateSandboxToken && (
                          <input className="form-input" style={{ background: '#fff', marginTop: 8, fontSize: 12 }} placeholder="输入独立的 Bearer Token" value={apiCreateSandboxToken} onChange={(e) => setApiCreateSandboxToken(e.target.value)} />
                        )}
                      </div>
                    )}
                  </div>
                </div>
                
                <div className="form-item" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>上传文件 API</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input className="form-input" style={{ background: '#fff' }} value={apiUploadFile} onChange={(e) => setApiUploadFile(e.target.value)} placeholder="输入绝对/相对路径" />
                    <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <i className="fa-solid fa-arrow-turn-down" style={{ transform: 'rotate(-90deg)' }} />
                      最终请求: <span style={{ fontFamily: 'monospace', color: '#1d4ed8' }}>{buildFinalUrl(targetApiUrl, apiUploadFile)}</span>
                    </div>
                    <div 
                      style={{ fontSize: 12, color: '#1d4ed8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                      onClick={() => setExpandedMapping(expandedMapping === 'upload' ? null : 'upload')}
                    >
                      <i className={`fa-solid fa-chevron-${expandedMapping === 'upload' ? 'up' : 'down'}`} style={{ fontSize: 10 }} />
                      展开参数映射配置
                    </div>
                    {expandedMapping === 'upload' && (
                      <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 12, marginTop: 4 }}>
                        <div style={{ paddingBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155', cursor: 'pointer', margin: 0 }}>
                            <input type="checkbox" checked={useUploadFileToken} onChange={(e) => setUseUploadFileToken(e.target.checked)} />
                            使用独立的鉴权 Token
                          </label>
                          {useUploadFileToken && (
                            <input className="form-input" style={{ background: '#fff', marginTop: 8, fontSize: 12 }} placeholder="输入独立的 Bearer Token" value={apiUploadFileToken} onChange={(e) => setApiUploadFileToken(e.target.value)} />
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 8 }}>[请求参数 (Request Form-Data)]</div>
                          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>目标系统接收文件的表单字段名是？(默认: file)</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>文件字段名:</span>
                            <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12 }} value={apiUploadField} onChange={(e) => setApiUploadField(e.target.value)} />
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>如何传递目标知识库 ID？</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <select className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, width: '100px' }} value={apiUploadKbLoc} onChange={(e) => setApiUploadKbLoc(e.target.value)}>
                              <option value="Body">Body</option>
                              <option value="Header">Header</option>
                              <option value="Query">Query</option>
                            </select>
                            <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>字段名:</span>
                            <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12 }} value={apiUploadKbField} onChange={(e) => setApiUploadKbField(e.target.value)} />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="form-item" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>提问检索 API</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input className="form-input" style={{ background: '#fff' }} value={apiQuery} onChange={(e) => setApiQuery(e.target.value)} placeholder="输入绝对/相对路径" />
                    <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <i className="fa-solid fa-arrow-turn-down" style={{ transform: 'rotate(-90deg)' }} />
                      最终请求: <span style={{ fontFamily: 'monospace', color: '#1d4ed8' }}>{buildFinalUrl(targetApiUrl, apiQuery)}</span>
                    </div>
                    <div 
                      style={{ fontSize: 12, color: '#1d4ed8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                      onClick={() => setExpandedMapping(expandedMapping === 'query' ? null : 'query')}
                    >
                      <i className={`fa-solid fa-chevron-${expandedMapping === 'query' ? 'up' : 'down'}`} style={{ fontSize: 10 }} />
                      展开参数映射配置 (Request & Response Mapping)
                    </div>
                    {expandedMapping === 'query' && (
                      <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 16, marginTop: 4 }}>
                        <div style={{ paddingBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155', cursor: 'pointer', margin: 0 }}>
                            <input type="checkbox" checked={useQueryToken} onChange={(e) => setUseQueryToken(e.target.checked)} />
                            使用独立的鉴权 Token
                          </label>
                          {useQueryToken && (
                            <input className="form-input" style={{ background: '#fff', marginTop: 8, fontSize: 12 }} placeholder="输入独立的 Bearer Token" value={apiQueryToken} onChange={(e) => setApiQueryToken(e.target.value)} />
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 8 }}>[请求参数映射 (Request Body)]</div>
                          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>平台将把测试集里的 Query 填入目标系统的哪个字段？</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>字段路径:</span>
                            <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, fontFamily: 'monospace' }} value={apiQueryReq} onChange={(e) => setApiQueryReq(e.target.value)} />
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 8 }}>[响应参数提取 (Response JSONPath)]</div>
                          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>平台从目标系统返回的 JSON 中，去哪里提取大模型的回答？</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                            <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>回答路径:</span>
                            <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, fontFamily: 'monospace' }} value={apiQueryResAns} onChange={(e) => setApiQueryResAns(e.target.value)} />
                          </div>
                          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>平台去哪里提取召回的参考文本段落 (Chunks)？</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>召回路径:</span>
                            <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, fontFamily: 'monospace' }} value={apiQueryResCtx} onChange={(e) => setApiQueryResCtx(e.target.value)} />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="form-item" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>清理沙箱 API</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input className="form-input" style={{ background: '#fff' }} value={apiCleanup} onChange={(e) => setApiCleanup(e.target.value)} placeholder="输入绝对/相对路径" />
                    <div style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <i className="fa-solid fa-arrow-turn-down" style={{ transform: 'rotate(-90deg)' }} />
                      最终请求: <span style={{ fontFamily: 'monospace', color: '#1d4ed8' }}>{buildFinalUrl(targetApiUrl, apiCleanup)}</span>
                    </div>
                    <div 
                      style={{ fontSize: 12, color: '#1d4ed8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                      onClick={() => setExpandedMapping(expandedMapping === 'cleanup' ? null : 'cleanup')}
                    >
                      <i className={`fa-solid fa-chevron-${expandedMapping === 'cleanup' ? 'up' : 'down'}`} style={{ fontSize: 10 }} />
                      展开参数映射配置 (Auth Override)
                    </div>
                    {expandedMapping === 'cleanup' && (
                      <div style={{ padding: '12px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', marginTop: 4 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155', cursor: 'pointer', margin: 0 }}>
                          <input type="checkbox" checked={useCleanupToken} onChange={(e) => setUseCleanupToken(e.target.checked)} />
                          使用独立的鉴权 Token
                        </label>
                        {useCleanupToken && (
                          <input className="form-input" style={{ background: '#fff', marginTop: 8, fontSize: 12 }} placeholder="输入独立的 Bearer Token" value={apiCleanupToken} onChange={(e) => setApiCleanupToken(e.target.value)} />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="drawer-footer" style={{ padding: '16px 24px', borderTop: '1px solid rgba(226,232,240,0.8)', display: 'flex', justifyContent: 'flex-end', gap: 12, background: 'white' }}>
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
                disabled={!targetName.trim() || !targetApiUrl.trim() || createTarget.isPending || updateTarget.isPending}
                onClick={() => {
                  const payload = {
                    name: targetName,
                    api_url: targetApiUrl,
                    auth_token: targetToken || undefined,
                    schema_mapping: {
                      api_create_sandbox: apiCreateSandbox,
                      api_upload_file: apiUploadFile,
                      api_query: apiQuery,
                      api_cleanup: apiCleanup,
                      api_query_req: apiQueryReq,
                      api_query_res_ans: apiQueryResAns,
                      api_query_res_ctx: apiQueryResCtx,
                      api_upload_field: apiUploadField,
                      api_upload_kb_loc: apiUploadKbLoc,
                      api_upload_kb_field: apiUploadKbField,
                      api_create_sandbox_token: useCreateSandboxToken ? apiCreateSandboxToken : undefined,
                      api_upload_file_token: useUploadFileToken ? apiUploadFileToken : undefined,
                      api_query_token: useQueryToken ? apiQueryToken : undefined,
                      api_cleanup_token: useCleanupToken ? apiCleanupToken : undefined
                    }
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
          </aside>
        </div>,
        document.body
      ) : null}
      {showQaModal ? createPortal(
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
                <label className="form-label">标准参考 (Reference Context) <span style={{ color: '#94a3b8', fontSize: 12, fontWeight: 'normal', marginLeft: 8 }}>(可选)</span></label>
                <textarea className="form-input" rows={3} value={qaReferenceContext} onChange={(e) => setQaReferenceContext(e.target.value)} placeholder="这道题本该检索到的完美原文，用于计算召回率..." />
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
                      { qa_id: editingQa.id, suite_id: currentSuiteId, query: qaQuery, expected_answer: qaAnswer, reference_context: qaReferenceContext || undefined },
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
                    { suite_id: currentSuiteId, query: qaQuery, expected_answer: qaAnswer, reference_context: qaReferenceContext || undefined },
                    {
                      onSuccess: () => {
                        setShowQaModal(false)
                        setQaQuery('')
                        setQaAnswer('')
                        setQaReferenceContext('')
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
        </div>,
        document.body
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
