import { UiSelect } from '../UiSelect'
import { SuiteSelect } from '../shared/SuiteSelect'
import { SearchInput } from '../shared/SearchInput'

type ParseRunsSectionProps = {
  suites: { id: string; name: string }[]
  targets: { id: string; name: string }[]
  parseRuns: any[]
  draftSuiteId: string
  draftTargetId: string
  setDraftSuiteId: (value: string) => void
  setDraftTargetId: (value: string) => void
  parseSearchText: string
  setParseSearchText: (value: string) => void
  createParsePending: boolean
  deleteParsePending: boolean
  retryParsePending: boolean
  onCreateParse: () => void
  onOpenParseSnapshot: (runId: string) => void
  onDeleteParseRun: (runId: string) => void
  onRetryParseRun: (runId: string) => void
}

export function ParseRunsSection({
  suites,
  targets,
  parseRuns,
  draftSuiteId,
  draftTargetId,
  setDraftSuiteId,
  setDraftTargetId,
  parseSearchText,
  setParseSearchText,
  createParsePending,
  deleteParsePending,
  retryParsePending,
  onCreateParse,
  onOpenParseSnapshot,
  onDeleteParseRun,
  onRetryParseRun
}: ParseRunsSectionProps) {
  return (
    <div className="panel-frame scheduling-panel-shell">
      <div className="asset-toolbar">
        <div className="asset-toolbar-left">
          <SearchInput
            value={parseSearchText}
            onChange={setParseSearchText}
            placeholder="搜索解析任务 ID..."
          />
          <SuiteSelect
            className="asset-filter-select"
            value={draftSuiteId}
            onChange={setDraftSuiteId}
            options={suites.map((s) => ({ label: s.name, value: s.id }))}
            placeholder="选择测试集"
          />
          <UiSelect className="asset-filter-select" value={draftTargetId} onChange={setDraftTargetId} options={targets.map((t) => ({ label: t.name, value: t.id }))} placeholder="选择目标环境" />
        </div>
        <div className="asset-toolbar-right">
          <button
            className="btn btn-primary"
            onClick={onCreateParse}
            disabled={!draftSuiteId || !draftTargetId || createParsePending}
            style={{ padding: '6px 16px', borderRadius: 6, fontWeight: 600, fontSize: 13 }}
          >
            <i className="fa-solid fa-rocket" style={{ marginRight: 6 }} /> 发起解析
          </button>
        </div>
      </div>

      <div className="panel-body">
      <div className="asset-table-wrap table-scroll" style={{ marginTop: 16 }}>
        <table className="asset-table">
          <thead>
            <tr>
              <th style={{ width: '18%' }}>Run ID</th>
              <th style={{ width: '12%' }}>状态</th>
              <th style={{ width: '16%' }}>测试集</th>
              <th style={{ width: '16%' }}>目标环境</th>
              <th style={{ width: '10%' }}>文档数</th>
              <th style={{ width: '10%' }}>Chunk 数</th>
              <th style={{ width: '8%' }}>耗时</th>
              <th style={{ width: '10%' }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {parseRuns.map((pr) => (
              <tr key={pr.id}>
                <td style={{ fontWeight: 600, color: '#0f172a' }} className="monitor-cell-mono">{pr.id}</td>
                <td>
                  <span className={`status-text ${pr.status === 'COMPLETED' ? 'success' : pr.status === 'RUNNING' ? 'pending' : 'error'}`}>
                    <i className={pr.status === 'COMPLETED' ? 'fa-solid fa-circle-check' : pr.status === 'RUNNING' ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-circle-xmark'} /> {pr.status}
                  </span>
                </td>
                <td style={{ color: '#334155' }}>{pr.suite_name || suites.find((s) => s.id === pr.suite_id)?.name || '-'}</td>
                <td style={{ color: '#334155' }}>{pr.target_name || targets.find((t) => t.id === pr.target_id)?.name || '-'}</td>
                <td style={{ color: '#64748b' }}>{pr.doc_count}</td>
                <td style={{ color: '#64748b' }}>{pr.chunk_count}</td>
                <td style={{ color: '#64748b' }}>{pr.duration}s</td>
                <td>
                  <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
                    <button className="asset-icon-btn primary" data-tooltip="查看分块快照" onClick={() => onOpenParseSnapshot(pr.id)}>
                      <i className="fa-solid fa-file-lines" />
                    </button>
                    <button className="asset-icon-btn warning" data-tooltip="重试任务" onClick={() => onRetryParseRun(pr.id)} disabled={retryParsePending}>
                      <i className="fa-solid fa-rotate-right" />
                    </button>
                    <button className="asset-icon-btn danger" data-tooltip="删除" onClick={() => onDeleteParseRun(pr.id)} disabled={deleteParsePending}>
                      <i className="fa-solid fa-trash-can" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {parseRuns.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>暂无解析任务</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      </div>
    </div>
  )
}
