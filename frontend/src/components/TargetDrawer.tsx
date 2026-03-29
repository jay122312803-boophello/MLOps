import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TargetConfig } from '../types/eval'

type TargetDrawerProps = {
  open: boolean
  onClose: () => void
  target: TargetConfig | null
  onSave: (payload: { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }) => void
  isPending: boolean
}

export function TargetDrawer({ open, onClose, target, onSave, isPending }: TargetDrawerProps) {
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

  useEffect(() => {
    if (open) {
      if (target) {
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
      } else {
        setTargetName('')
        setTargetApiUrl('')
        setTargetToken('')
        setApiCreateSandbox('/sandbox/create')
        setApiUploadFile('/sandbox/upload')
        setApiQuery('/sandbox/query')
        setApiCleanup('/sandbox/cleanup')
        setApiQueryReq('payload.question')
        setApiQueryResAns('$.data.answer')
        setApiQueryResCtx('$.data.contexts[*].content')
        setApiUploadField('file')
        setApiUploadKbLoc('Body')
        setApiUploadKbField('kb_id')
        setUseCreateSandboxToken(false)
        setApiCreateSandboxToken('')
        setUseUploadFileToken(false)
        setApiUploadFileToken('')
        setUseQueryToken(false)
        setApiQueryToken('')
        setUseCleanupToken(false)
        setApiCleanupToken('')
      }
      setExpandedMapping(null)
    }
  }, [open, target])

  const buildFinalUrl = (baseUrl: string, route: string) => {
    if (!route) return ''
    if (route.startsWith('http://') || route.startsWith('https://')) return route
    const cleanBase = (baseUrl || '').replace(/\/+$/, '')
    const cleanRoute = route.replace(/^\/+/, '')
    if (!cleanBase) return `/${cleanRoute}`
    return `${cleanBase}/${cleanRoute}`
  }

  if (!open) return null

  return createPortal(
    <div className="portal-root">
      <div className="run-drawer-mask" onClick={onClose} />
      <aside className="run-drawer open">
        <div className="run-drawer-header">
          <div style={{ fontWeight: 800 }}>{target ? '编辑目标环境' : '新建目标环境'}</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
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
          <button className="btn btn-outline" onClick={onClose}>取消</button>
          <button
            className="btn btn-primary"
            disabled={!targetName.trim() || !targetApiUrl.trim() || isPending}
            onClick={() => {
              onSave({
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
              })
            }}
          >
            保存
          </button>
        </div>
      </aside>
    </div>,
    document.body
  )
}
