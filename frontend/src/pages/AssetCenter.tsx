import { useMemo, useState } from 'react'
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { GoldenQA, TargetConfig, TestSuite } from '../types/eval'

type AssetCenterProps = {
  suites: TestSuite[]
  targets: TargetConfig[]
  createSuite: UseMutationResult<TestSuite, Error, { name: string; description?: string }, unknown>
  createTarget: UseMutationResult<TargetConfig, Error, { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  createGoldenQa: UseMutationResult<GoldenQA, Error, { suite_id: string; query: string; expected_answer: string }, unknown>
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
  suiteQasQuery,
  assetSection,
  onSelectedSuiteIdChange
}: AssetCenterProps) {
  const [showSuiteDrawer, setShowSuiteDrawer] = useState(false)
  const [showTargetDrawer, setShowTargetDrawer] = useState(false)
  const [currentSuiteId, setCurrentSuiteId] = useState('')
  const [suiteName, setSuiteName] = useState('Phase1 混淆测试集')
  const [suiteDescription, setSuiteDescription] = useState('用于评估高混淆知识库的基准测试集')
  const [suiteUploadFiles, setSuiteUploadFiles] = useState('')
  const [qaQuery, setQaQuery] = useState('请概述文档解析流程')
  const [qaAnswer, setQaAnswer] = useState('文档通过异步解析后入库，检索阶段先向量召回后再生成回答。')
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
              <button className="btn btn-primary" onClick={() => setShowTargetDrawer(true)}>
                <i className="fa-solid fa-plus" />
                新建目标环境
              </button>
            )}
          </div>
        </div>

        <div className="panel-body">
          {assetSection === '测试集' ? (
            currentSuiteId ? (
              <div className="card" style={{ padding: 16 }}>
                <div className="page-head" style={{ marginBottom: 12 }}>
                  <div className="page-head-left">
                    <div className="page-title-row">
                      <button className="btn btn-ghost btn-sm" onClick={() => setCurrentSuiteId('')}>
                        <i className="fa-solid fa-arrow-left" />
                        返回列表
                      </button>
                      <h2 style={{ margin: 0, fontSize: 18 }}>{currentSuite?.name || '测试集详情'}</h2>
                    </div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 13 }}>{currentSuite?.description || '暂无描述'}</div>
                  </div>
                  <div className="page-actions">
                    <button className="btn btn-outline">批量导入 Excel/CSV（预留）</button>
                  </div>
                </div>
                <div className="form-grid-2">
                  <div className="form-item">
                    <label className="form-label">Query</label>
                    <input className="form-input" value={qaQuery} onChange={(e) => setQaQuery(e.target.value)} />
                  </div>
                  <div className="form-item">
                    <label className="form-label">标准答案</label>
                    <input className="form-input" value={qaAnswer} onChange={(e) => setQaAnswer(e.target.value)} />
                  </div>
                </div>
                <div style={{ marginBottom: 14 }}>
                  <button
                    className="btn btn-primary"
                    disabled={!qaQuery.trim() || !qaAnswer.trim() || createGoldenQa.isPending}
                    onClick={() => createGoldenQa.mutate({ suite_id: currentSuiteId, query: qaQuery, expected_answer: qaAnswer })}
                  >
                    添加 QA
                  </button>
                </div>
                <div className="table-scroll">
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left', padding: '8px 6px' }}>Query</th>
                        <th style={{ textAlign: 'left', padding: '8px 6px' }}>标准答案</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(suiteQasQuery.data || []).map((qa) => (
                        <tr key={qa.id}>
                          <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>{qa.query}</td>
                          <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)', color: 'var(--text-sub)' }}>{qa.expected_answer}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="grid-servers">
                {suites.map((suite) => (
                  <div key={suite.id} className="card server-card">
                    <div className="server-icon"><i className="fa-solid fa-flask-vial" /></div>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>
                      <button className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={() => {
                        setCurrentSuiteId(suite.id)
                        onSelectedSuiteIdChange(suite.id)
                      }}>
                        {suite.name}
                      </button>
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
            <div className="card" style={{ padding: 16 }}>
              <div style={{ fontWeight: 700, marginBottom: 12 }}>目标环境列表</div>
              <div className="table-scroll">
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>名称</th>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>API URL</th>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>Token</th>
                      <th style={{ textAlign: 'left', padding: '8px 6px' }}>Schema 字段数</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targets.map((target) => (
                      <tr key={target.id}>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>{target.name}</td>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }} className="monitor-cell-mono">{target.api_url}</td>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>{target.auth_token ? '已配置' : '未配置'}</td>
                        <td style={{ padding: '8px 6px', borderTop: '1px solid var(--border)' }}>{Object.keys(target.schema_mapping || {}).length}</td>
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
        <div className="drawer-overlay" onClick={() => setShowTargetDrawer(false)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <span>新建目标环境</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowTargetDrawer(false)}>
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
              <button className="btn btn-outline" onClick={() => setShowTargetDrawer(false)}>取消</button>
              <button
                className="btn btn-primary"
                disabled={!targetName.trim() || !targetApiUrl.trim() || !!mappingError || createTarget.isPending}
                onClick={() => {
                  createTarget.mutate(
                    {
                      name: targetName,
                      api_url: targetApiUrl,
                      auth_token: targetToken || undefined,
                      schema_mapping: JSON.parse(mappingText)
                    },
                    { onSuccess: () => setShowTargetDrawer(false) }
                  )
                }}
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
