import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TargetConfig } from '../types/eval'

type TargetDrawerProps = {
  open: boolean
  onClose: () => void
  target: TargetConfig | null
  onSave: (payload: { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }) => void
  isPending: boolean
}

const DEFAULT_ROUTES = {
  create_sandbox: '/sandbox/create',
  upload_file: '/sandbox/upload',
  trigger_vectorize: '/sandbox/vectorize',
  parse_status: '/sandbox/parse-status',
  query_e2e: '/sandbox/query',
  retrieve_only: '/sandbox/retrieve',
  generate_only: '/sandbox/generate',
  cleanup: '/sandbox/cleanup',
  sandbox_status: '/sandbox/status'
} as const

type ApiFieldKey = keyof typeof DEFAULT_ROUTES
type GroupKey = 'ingestion' | 'inference' | 'lifecycle'
const OPTIONAL_API_KEYS: ApiFieldKey[] = ['trigger_vectorize', 'parse_status', 'retrieve_only', 'generate_only', 'sandbox_status']
const DEFAULT_MANAGEMENT_URL = 'http://10.88.36.61:23018'
const DEFAULT_INFERENCE_URL = 'http://10.88.36.61:23118'
const DEFAULT_INTERNAL_TEMPLATE = {
  adapter_version: 'internal_v1.0',
  global_headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer {{global_token}}'
  },
  endpoints: {
    step1_create_space: {
      base: 'management',
      request: { method: 'POST', path: '/web/knowledgeSpace/add', body: { name: '{{space_name}}', attribute: 2, label: '20', description: '{{description}}', parentId: null } },
      response: { expect_status: 200 }
    },
    step2_get_space_id: {
      base: 'management',
      request: { method: 'GET', path: '/web/knowledgeSpace/spaceList', params: { pageSize: 50, pageNumber: 1 } },
      response: { expect_status: 200, extract: { target_space_id: "$.data.pages[?(@.name=='{{space_name}}')].id" } }
    },
    step3_upload_file: {
      base: 'management',
      request: { method: 'POST', path: '/web/knowledgeSpace/fileUpload', formData: { spaceId: '{{target_space_id}}', file: '{{current_file_path}}' } },
      response: { expect_status: 200, extract: { uploaded_file_id: '$.data.id', uploaded_file_name: '$.data.fileName' } }
    },
    step4_check_file: {
      base: 'management',
      request: { method: 'POST', path: '/web/knowledgeSpaceFile/checkFile', body: { spaceId: '{{target_space_id}}', uploadList: '{{upload_check_list}}' } },
      response: { expect_status: 200 }
    },
    step5_save_file: {
      base: 'management',
      request: { method: 'POST', path: '/web/knowledgeSpace/saveFile', body: { spaceId: '{{target_space_id}}', uploadList: '{{upload_save_list}}' } },
      response: { expect_status: 200 }
    },
    step6_poll_file_list: {
      base: 'management',
      request: { method: 'POST', path: '/web/knowledgeSpace/getFileList', body: { pageSize: 10, pageNumber: 1, keywords: '', spaceId: '{{target_space_id}}' } },
      response: { expect_status: 200 }
    },
    step7_publish_file: {
      base: 'management',
      request: { method: 'POST', path: '/web/knowledgeSpace/publishFile', body: { spaceId: '{{target_space_id}}', event: 'PUBLISHED', ids: '{{publish_ids}}' } },
      response: { expect_status: 200 }
    },
    step8_fetch_chunks: {
      base: 'inference',
      request: { method: 'GET', path: '/v1/kn_json/{{kn_id}}/content' },
      response: { expect_status: 200 }
    },
    step9_execute_qa: {
      base: 'inference',
      request: {
        method: 'POST',
        path: '/v1/qa/chat_v2',
        body: {
          query: '{{query}}',
          session_id: 'mlops_{{run_id}}',
          user_id: 'mlops_eval',
          retrieval_way: 'dense',
          if_rag: true,
          vector_filter_cond: { filter_ext_1: ['{{target_space_id}}'] },
          vector_limit: 10,
          rerank_score_threshold: 0.1
        }
      },
      response: { expect_status: 200 }
    }
  }
}

const API_GROUPS: Array<{ key: GroupKey; title: string; subtitle: string; items: Array<{ key: ApiFieldKey; label: string }> }> = [
  {
    key: 'ingestion',
    title: '📦 数据入库与解析链路',
    subtitle: '用于【解析与分块】测试',
    items: [
      { key: 'create_sandbox', label: '创建临时库接口' },
      { key: 'upload_file', label: '上传文件接口' },
      { key: 'trigger_vectorize', label: '触发解析与向量化接口' },
      { key: 'parse_status', label: '查询解析进度接口' }
    ]
  },
  {
    key: 'inference',
    title: '🎯 检索与问答链路',
    subtitle: '用于【检索与回答】评测',
    items: [
      { key: 'query_e2e', label: '端到端问答接口' },
      { key: 'retrieve_only', label: '独立检索接口' },
      { key: 'generate_only', label: '独立生成接口' }
    ]
  },
  {
    key: 'lifecycle',
    title: '⚙️ 生命周期管理',
    subtitle: '用于沙箱兜底',
    items: [
      { key: 'cleanup', label: '清理沙箱接口' },
      { key: 'sandbox_status', label: '获取沙箱状态接口' }
    ]
  }
]

export function TargetDrawer({ open, onClose, target, onSave, isPending }: TargetDrawerProps) {
  const [targetName, setTargetName] = useState('')
  const [targetApiUrl, setTargetApiUrl] = useState('')
  const [targetToken, setTargetToken] = useState('')
  const [adapterMode, setAdapterMode] = useState<'generic' | 'internal_v1'>('generic')
  const [managementUrl, setManagementUrl] = useState(DEFAULT_MANAGEMENT_URL)
  const [inferenceUrl, setInferenceUrl] = useState(DEFAULT_INFERENCE_URL)
  const [internalTemplateJson, setInternalTemplateJson] = useState(JSON.stringify(DEFAULT_INTERNAL_TEMPLATE, null, 2))
  const [templateError, setTemplateError] = useState('')
  const [routes, setRoutes] = useState<Record<ApiFieldKey, string>>({ ...DEFAULT_ROUTES })
  const [apiQueryReq, setApiQueryReq] = useState('payload.question')
  const [apiQueryResAns, setApiQueryResAns] = useState('$.data.answer')
  const [apiQueryResCtx, setApiQueryResCtx] = useState('$.data.contexts[*].content')
  const [apiUploadField, setApiUploadField] = useState('file')
  const [apiUploadKbLoc, setApiUploadKbLoc] = useState('Body')
  const [apiUploadKbField, setApiUploadKbField] = useState('kb_id')
  const [tokenEnabled, setTokenEnabled] = useState<Record<ApiFieldKey, boolean>>({
    create_sandbox: false,
    upload_file: false,
    trigger_vectorize: false,
    parse_status: false,
    query_e2e: false,
    retrieve_only: false,
    generate_only: false,
    cleanup: false,
    sandbox_status: false
  })
  const [tokenValues, setTokenValues] = useState<Record<ApiFieldKey, string>>({
    create_sandbox: '',
    upload_file: '',
    trigger_vectorize: '',
    parse_status: '',
    query_e2e: '',
    retrieve_only: '',
    generate_only: '',
    cleanup: '',
    sandbox_status: ''
  })
  const [expandedGroup, setExpandedGroup] = useState<GroupKey | null>('ingestion')
  const [expandedAdvancedGroup, setExpandedAdvancedGroup] = useState<GroupKey | null>(null)
  const [activeTipGroup, setActiveTipGroup] = useState<GroupKey | null>(null)
  const tipTimerRef = useRef<number | null>(null)
  const closeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (open) {
      if (target) {
        setTargetName(target.name)
        setTargetApiUrl(target.api_url)
        setTargetToken(target.auth_token || '')
        const schema = (target.schema_mapping as any) || {}
        const internalConfig = schema.internal_v1 || {}
        if (schema.adapter_type === 'internal_v1') {
          setAdapterMode('internal_v1')
          setManagementUrl(internalConfig.management_url || schema.management_url || target.api_url || DEFAULT_MANAGEMENT_URL)
          setInferenceUrl(internalConfig.inference_url || schema.inference_url || DEFAULT_INFERENCE_URL)
          setInternalTemplateJson(JSON.stringify(internalConfig.templates || DEFAULT_INTERNAL_TEMPLATE, null, 2))
          setTemplateError('')
        } else {
          setAdapterMode('generic')
          setManagementUrl(DEFAULT_MANAGEMENT_URL)
          setInferenceUrl(DEFAULT_INFERENCE_URL)
          setInternalTemplateJson(JSON.stringify(DEFAULT_INTERNAL_TEMPLATE, null, 2))
          setTemplateError('')
        }
        const capabilities = schema.capabilities || {}
        const ingestion = capabilities.ingestion || {}
        const inference = capabilities.inference || {}
        const lifecycle = capabilities.lifecycle || {}
        setRoutes({
          create_sandbox: ingestion.create_sandbox || schema.api_create_sandbox || DEFAULT_ROUTES.create_sandbox,
          upload_file: ingestion.upload_file || schema.api_upload_file || DEFAULT_ROUTES.upload_file,
          trigger_vectorize: ingestion.trigger_vectorize || DEFAULT_ROUTES.trigger_vectorize,
          parse_status: ingestion.parse_status || DEFAULT_ROUTES.parse_status,
          query_e2e: inference.query_e2e || schema.api_query || DEFAULT_ROUTES.query_e2e,
          retrieve_only: inference.retrieve_only || DEFAULT_ROUTES.retrieve_only,
          generate_only: inference.generate_only || DEFAULT_ROUTES.generate_only,
          cleanup: lifecycle.cleanup || schema.api_cleanup || DEFAULT_ROUTES.cleanup,
          sandbox_status: lifecycle.sandbox_status || DEFAULT_ROUTES.sandbox_status
        })
        setApiQueryReq(schema.api_query_req || 'payload.question')
        setApiQueryResAns(schema.api_query_res_ans || '$.data.answer')
        setApiQueryResCtx(schema.api_query_res_ctx || '$.data.contexts[*].content')
        setApiUploadField(schema.api_upload_field || 'file')
        setApiUploadKbLoc(schema.api_upload_kb_loc || 'Body')
        setApiUploadKbField(schema.api_upload_kb_field || 'kb_id')
        const authOverrides = schema.auth_overrides || {}
        const authIngestion = authOverrides.ingestion || {}
        const authInference = authOverrides.inference || {}
        const authLifecycle = authOverrides.lifecycle || {}
        const nextTokenValues: Record<ApiFieldKey, string> = {
          create_sandbox: authIngestion.create_sandbox || schema.api_create_sandbox_token || '',
          upload_file: authIngestion.upload_file || schema.api_upload_file_token || '',
          trigger_vectorize: authIngestion.trigger_vectorize || '',
          parse_status: authIngestion.parse_status || '',
          query_e2e: authInference.query_e2e || schema.api_query_token || '',
          retrieve_only: authInference.retrieve_only || '',
          generate_only: authInference.generate_only || '',
          cleanup: authLifecycle.cleanup || schema.api_cleanup_token || '',
          sandbox_status: authLifecycle.sandbox_status || ''
        }
        setTokenValues(nextTokenValues)
        setTokenEnabled({
          create_sandbox: !!nextTokenValues.create_sandbox,
          upload_file: !!nextTokenValues.upload_file,
          trigger_vectorize: !!nextTokenValues.trigger_vectorize,
          parse_status: !!nextTokenValues.parse_status,
          query_e2e: !!nextTokenValues.query_e2e,
          retrieve_only: !!nextTokenValues.retrieve_only,
          generate_only: !!nextTokenValues.generate_only,
          cleanup: !!nextTokenValues.cleanup,
          sandbox_status: !!nextTokenValues.sandbox_status
        })
      } else {
        setTargetName('')
        setTargetApiUrl('')
        setTargetToken('')
        setAdapterMode('generic')
        setManagementUrl(DEFAULT_MANAGEMENT_URL)
        setInferenceUrl(DEFAULT_INFERENCE_URL)
        setInternalTemplateJson(JSON.stringify(DEFAULT_INTERNAL_TEMPLATE, null, 2))
        setTemplateError('')
        setRoutes({ ...DEFAULT_ROUTES })
        setApiQueryReq('payload.question')
        setApiQueryResAns('$.data.answer')
        setApiQueryResCtx('$.data.contexts[*].content')
        setApiUploadField('file')
        setApiUploadKbLoc('Body')
        setApiUploadKbField('kb_id')
        setTokenEnabled({
          create_sandbox: false,
          upload_file: false,
          trigger_vectorize: false,
          parse_status: false,
          query_e2e: false,
          retrieve_only: false,
          generate_only: false,
          cleanup: false,
          sandbox_status: false
        })
        setTokenValues({
          create_sandbox: '',
          upload_file: '',
          trigger_vectorize: '',
          parse_status: '',
          query_e2e: '',
          retrieve_only: '',
          generate_only: '',
          cleanup: '',
          sandbox_status: ''
        })
      }
      setExpandedGroup('ingestion')
      setExpandedAdvancedGroup(null)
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

  const authOverrides = useMemo(() => {
    const build = (keys: ApiFieldKey[]) =>
      keys.reduce<Record<string, string>>((acc, key) => {
        if (tokenEnabled[key] && tokenValues[key].trim()) acc[key] = tokenValues[key].trim()
        return acc
      }, {})
    return {
      ingestion: build(['create_sandbox', 'upload_file', 'trigger_vectorize', 'parse_status']),
      inference: build(['query_e2e', 'retrieve_only', 'generate_only']),
      lifecycle: build(['cleanup', 'sandbox_status'])
    }
  }, [tokenEnabled, tokenValues])

  const clearTipTimer = () => {
    if (tipTimerRef.current) {
      window.clearTimeout(tipTimerRef.current)
      tipTimerRef.current = null
    }
  }

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  const openTipWithDelay = (key: GroupKey) => {
    clearTipTimer()
    clearCloseTimer()
    tipTimerRef.current = window.setTimeout(() => {
      setActiveTipGroup(key)
      tipTimerRef.current = null
    }, 500)
  }

  const scheduleCloseTip = () => {
    clearTipTimer()
    clearCloseTimer()
    closeTimerRef.current = window.setTimeout(() => {
      setActiveTipGroup(null)
      closeTimerRef.current = null
    }, 120)
  }

  const keepTipOpen = (key: GroupKey) => {
    clearTipTimer()
    clearCloseTimer()
    setActiveTipGroup(key)
  }

  useEffect(() => {
    return () => {
      clearTipTimer()
      clearCloseTimer()
    }
  }, [])

  const hasAdvancedConfigured = (key: ApiFieldKey) => {
    if (tokenEnabled[key] && tokenValues[key].trim()) return true
    if (key === 'upload_file') {
      return apiUploadField !== 'file' || apiUploadKbLoc !== 'Body' || apiUploadKbField !== 'kb_id'
    }
    if (key === 'query_e2e') {
      return apiQueryReq !== 'payload.question' || apiQueryResAns !== '$.data.answer' || apiQueryResCtx !== '$.data.contexts[*].content'
    }
    return false
  }

  const getGroupRequestRows = (group: { items: Array<{ key: ApiFieldKey; label: string }> }) => {
    return group.items.map((item) => ({
      label: item.label,
      url: buildFinalUrl(targetApiUrl, routes[item.key]) || '未配置'
    }))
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
            <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>
              名称
              <span style={{ color: '#ef4444', marginLeft: 4 }}>*</span>
            </label>
            <input className="form-input" style={{ background: '#fff' }} value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder="例如：开发环境 RAG" />
          </div>
          <div className="form-item">
            <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>接入模式</label>
            <select
              className="form-input"
              style={{ background: '#fff' }}
              value={adapterMode}
              onChange={(e) => setAdapterMode(e.target.value as 'generic' | 'internal_v1')}
            >
              <option value="generic">通用路由配置</option>
              <option value="internal_v1">内部系统适配器</option>
            </select>
          </div>
          {adapterMode === 'internal_v1' ? (
            <>
              <div className="form-item">
                <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>
                  控制面 API URL
                  <span style={{ color: '#ef4444', marginLeft: 4 }}>*</span>
                </label>
                <input className="form-input" style={{ background: '#fff' }} value={managementUrl} onChange={(e) => setManagementUrl(e.target.value)} placeholder={DEFAULT_MANAGEMENT_URL} />
              </div>
              <div className="form-item">
                <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>
                  数据面 API URL
                  <span style={{ color: '#ef4444', marginLeft: 4 }}>*</span>
                </label>
                <input className="form-input" style={{ background: '#fff' }} value={inferenceUrl} onChange={(e) => setInferenceUrl(e.target.value)} placeholder={DEFAULT_INFERENCE_URL} />
              </div>
              <div className="form-item">
                <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>适配器模板 JSON</label>
                <textarea
                  className="form-input"
                  style={{ minHeight: 220, background: '#0b1220', color: '#dbeafe', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: 12 }}
                  value={internalTemplateJson}
                  onChange={(e) => {
                    setInternalTemplateJson(e.target.value)
                    try {
                      const parsed = JSON.parse(e.target.value)
                      if (!parsed || typeof parsed !== 'object') throw new Error('模板必须是 JSON 对象')
                      setTemplateError('')
                    } catch (error: any) {
                      setTemplateError(error?.message || '模板 JSON 非法')
                    }
                  }}
                />
                {templateError ? <div style={{ marginTop: 6, color: '#ef4444', fontSize: 12 }}>模板错误：{templateError}</div> : <div style={{ marginTop: 6, color: '#64748b', fontSize: 12 }}>支持 {'{{var}}'} 变量插值与 JSONPath extract 配置。</div>}
              </div>
            </>
          ) : null}
          {adapterMode === 'generic' ? (
            <div className="form-item">
              <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>
                默认地址
                <span style={{ color: '#ef4444', marginLeft: 4 }}>*</span>
              </label>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>用于未指定完整域名的子路由。</div>
              <input className="form-input" style={{ background: '#fff' }} value={targetApiUrl} onChange={(e) => setTargetApiUrl(e.target.value)} placeholder="例如：http://your-rag-service/api" />
            </div>
          ) : null}
          <div className="form-item">
            <label className="form-label" style={{ fontWeight: 600, color: '#334155' }}>认证令牌</label>
            <input className="form-input" style={{ background: '#fff' }} value={targetToken} onChange={(e) => setTargetToken(e.target.value)} placeholder="Bearer Token" />
          </div>
          {adapterMode === 'generic' ? (
          <>
          <div className="asset-borderless-title" style={{ marginTop: 24, marginBottom: 16, fontWeight: 800, fontSize: 14 }}>能力分组接口配置</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {API_GROUPS.map((group) => {
              const groupItems = group.items.map((i) => i.key)
              const configuredCount = groupItems.filter((k) => hasAdvancedConfigured(k)).length
              return (
                <div key={group.key} style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'visible' }}>
                  <div
                    onClick={() => setExpandedGroup(expandedGroup === group.key ? null : group.key)}
                    style={{ padding: '12px 14px', background: '#f8fafc', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: 8, position: 'relative' }}>
                        <span>{group.title}</span>
                        <button
                          type="button"
                          onClick={(e) => e.stopPropagation()}
                          onMouseEnter={() => openTipWithDelay(group.key)}
                          onMouseLeave={scheduleCloseTip}
                          onFocus={() => openTipWithDelay(group.key)}
                          onBlur={scheduleCloseTip}
                          style={{ width: 16, height: 16, borderRadius: 999, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#64748b', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0, cursor: 'pointer' }}
                        >
                          <i className="fa-solid fa-circle-info" style={{ fontSize: 10 }} />
                        </button>
                        {activeTipGroup === group.key ? (
                          <div
                            onMouseEnter={() => keepTipOpen(group.key)}
                            onMouseLeave={scheduleCloseTip}
                            style={{ position: 'absolute', left: 0, top: 'calc(100% + 8px)', zIndex: 24, padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', boxShadow: '0 8px 20px rgba(15,23,42,0.08)', fontSize: 12, color: '#1e293b', whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', gap: 4 }}
                          >
                            <div style={{ color: '#475569', fontWeight: 600 }}>本组请求情况</div>
                            {getGroupRequestRows(group).map((row) => (
                              <div key={row.label} style={{ whiteSpace: 'nowrap' }}>
                                <span style={{ color: '#475569' }}>{row.label}：</span>
                                <span style={{ color: '#334155', fontFamily: 'monospace' }}>{row.url}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{group.subtitle}</div>
                    </div>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setExpandedAdvancedGroup(expandedAdvancedGroup === group.key ? null : group.key)
                        }}
                        style={{ fontSize: 12, color: '#334155', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', border: '1px solid #cbd5e1', borderRadius: 999, background: '#fff' }}
                      >
                        <i className={`fa-solid fa-sliders ${expandedAdvancedGroup === group.key ? 'fa-rotate-180' : ''}`} style={{ fontSize: 10, color: '#475569' }} />
                        高级配置中心
                        {configuredCount > 0 ? <span style={{ color: '#2563eb' }}>{configuredCount}</span> : null}
                      </button>
                      <i className={`fa-solid fa-chevron-${expandedGroup === group.key ? 'up' : 'down'}`} style={{ fontSize: 11, color: '#64748b' }} />
                    </div>
                  </div>
                  {expandedGroup === group.key ? (
                    <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {group.items.map((item) => (
                        <div key={item.key} className="form-item" style={{ marginBottom: 0, border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, background: '#fff' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, position: 'relative' }}>
                              <label className="form-label" style={{ fontSize: 12, fontWeight: 700, color: '#334155', margin: 0 }}>
                                {item.label}
                                {!OPTIONAL_API_KEYS.includes(item.key) ? <span style={{ color: '#ef4444', marginLeft: 4 }}>*</span> : null}
                              </label>
                            </div>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              {hasAdvancedConfigured(item.key) ? (
                                <span style={{ fontSize: 11, lineHeight: '16px', padding: '0 8px', borderRadius: 999, border: '1px solid #93c5fd', color: '#1d4ed8', background: '#eff6ff' }}>
                                  已配置高级项
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <input
                            className="form-input"
                            style={{ background: '#fff' }}
                            value={routes[item.key]}
                            onChange={(e) => setRoutes((prev) => ({ ...prev, [item.key]: e.target.value }))}
                            placeholder="输入绝对/相对路径"
                          />
                          {expandedAdvancedGroup === group.key ? (
                            <div style={{ marginTop: 10, border: '1px dashed #cbd5e1', borderRadius: 8, background: '#f8fafc', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#334155', cursor: 'pointer', margin: 0 }}>
                                <input
                                  type="checkbox"
                                  checked={tokenEnabled[item.key]}
                                  onChange={(e) => setTokenEnabled((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                                />
                                使用独立的鉴权 Token
                              </label>
                              {tokenEnabled[item.key] ? (
                                <input
                                  className="form-input"
                                  style={{ background: '#fff', fontSize: 12 }}
                                  placeholder="输入独立的 Bearer Token"
                                  value={tokenValues[item.key]}
                                  onChange={(e) => setTokenValues((prev) => ({ ...prev, [item.key]: e.target.value }))}
                                />
                              ) : null}
                              {item.key === 'upload_file' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>上传文件参数映射</div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>文件字段名:</span>
                                    <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12 }} value={apiUploadField} onChange={(e) => setApiUploadField(e.target.value)} />
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <select className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, width: 100 }} value={apiUploadKbLoc} onChange={(e) => setApiUploadKbLoc(e.target.value)}>
                                      <option value="Body">Body</option>
                                      <option value="Header">Header</option>
                                      <option value="Query">Query</option>
                                    </select>
                                    <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>字段名:</span>
                                    <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12 }} value={apiUploadKbField} onChange={(e) => setApiUploadKbField(e.target.value)} />
                                  </div>
                                </div>
                              ) : null}
                              {item.key === 'query_e2e' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>端到端问答映射</div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>Query 字段路径:</span>
                                    <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, fontFamily: 'monospace' }} value={apiQueryReq} onChange={(e) => setApiQueryReq(e.target.value)} />
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>回答 JSONPath:</span>
                                    <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, fontFamily: 'monospace' }} value={apiQueryResAns} onChange={(e) => setApiQueryResAns(e.target.value)} />
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <span style={{ fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>召回 JSONPath:</span>
                                    <input className="form-input" style={{ background: '#fff', padding: '4px 8px', fontSize: 12, fontFamily: 'monospace' }} value={apiQueryResCtx} onChange={(e) => setApiQueryResCtx(e.target.value)} />
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
          </>
          ) : (
            <div style={{ marginTop: 18, padding: '12px 14px', borderRadius: 10, border: '1px solid #e2e8f0', background: '#f8fafc', color: '#475569', fontSize: 13, lineHeight: 1.7 }}>
              已启用内部系统适配器。路由映射与九步流水线由后端统一处理，当前仅需配置控制面与数据面地址。
            </div>
          )}
        </div>
        <div className="drawer-footer" style={{ padding: '16px 24px', borderTop: '1px solid rgba(226,232,240,0.8)', display: 'flex', justifyContent: 'flex-end', gap: 12, background: 'white' }}>
          <button className="btn btn-outline" onClick={onClose}>取消</button>
          <button
            className="btn btn-primary"
            disabled={!targetName.trim() || (adapterMode === 'internal_v1' ? (!managementUrl.trim() || !inferenceUrl.trim() || !!templateError) : !targetApiUrl.trim()) || isPending}
            onClick={() => {
              let parsedTemplate: any = null
              if (adapterMode === 'internal_v1') {
                try {
                  parsedTemplate = JSON.parse(internalTemplateJson)
                  setTemplateError('')
                } catch (error: any) {
                  setTemplateError(error?.message || '模板 JSON 非法')
                  return
                }
              }
              const internalSchema = {
                adapter_type: 'internal_v1',
                management_url: managementUrl.trim(),
                inference_url: inferenceUrl.trim(),
                internal_v1: {
                  management_url: managementUrl.trim(),
                  inference_url: inferenceUrl.trim(),
                  poll_max_retries: 60,
                  poll_interval_seconds: 5,
                  request_timeout_seconds: 60,
                  templates: parsedTemplate
                }
              }
              const genericSchema = {
                default_base_url: targetApiUrl,
                global_token: targetToken || undefined,
                capabilities: {
                  ingestion: {
                    create_sandbox: routes.create_sandbox,
                    upload_file: routes.upload_file,
                    trigger_vectorize: routes.trigger_vectorize,
                    parse_status: routes.parse_status
                  },
                  inference: {
                    query_e2e: routes.query_e2e,
                    retrieve_only: routes.retrieve_only,
                    generate_only: routes.generate_only
                  },
                  lifecycle: {
                    cleanup: routes.cleanup,
                    sandbox_status: routes.sandbox_status
                  }
                },
                auth_overrides: authOverrides,
                request_response_mapping: {
                  upload_file: {
                    file_field: apiUploadField,
                    kb_id_location: apiUploadKbLoc,
                    kb_id_field: apiUploadKbField
                  },
                  query_e2e: {
                    request_query_path: apiQueryReq,
                    response_answer_path: apiQueryResAns,
                    response_context_path: apiQueryResCtx
                  }
                },
                api_create_sandbox: routes.create_sandbox,
                api_upload_file: routes.upload_file,
                api_query: routes.query_e2e,
                api_cleanup: routes.cleanup,
                api_query_req: apiQueryReq,
                api_query_res_ans: apiQueryResAns,
                api_query_res_ctx: apiQueryResCtx,
                api_upload_field: apiUploadField,
                api_upload_kb_loc: apiUploadKbLoc,
                api_upload_kb_field: apiUploadKbField,
                api_create_sandbox_token: tokenEnabled.create_sandbox ? tokenValues.create_sandbox : undefined,
                api_upload_file_token: tokenEnabled.upload_file ? tokenValues.upload_file : undefined,
                api_query_token: tokenEnabled.query_e2e ? tokenValues.query_e2e : undefined,
                api_cleanup_token: tokenEnabled.cleanup ? tokenValues.cleanup : undefined
              }
              onSave({
                name: targetName,
                api_url: adapterMode === 'internal_v1' ? managementUrl.trim() : targetApiUrl,
                auth_token: targetToken || undefined,
                schema_mapping: adapterMode === 'internal_v1' ? internalSchema : genericSchema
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
