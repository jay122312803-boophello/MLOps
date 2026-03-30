import type { EvalRun } from '../../types/eval'
import { UiSelect } from '../UiSelect'
import { SearchInput } from '../shared/SearchInput'
import { SuiteSelect } from '../shared/SuiteSelect'

type EvalRunsSectionProps = {
  suites: { id: string; name: string }[]
  targets: { id: string; name: string }[]
  sandboxes: any[]
  pagedRuns: EvalRun[]
  runsPageSize: number
  runsTotal: number
  runsPage: number
  runsTotalPages: number
  draftSuiteId: string
  draftTargetId: string
  draftVersion: string
  searchText: string
  suiteNameMap: Record<string, string>
  targetNameMap: Record<string, string>
  runEvalPending: boolean
  liveRunId: string
  setRunsPage: (updater: (value: number) => number) => void
  setSearchText: (value: string) => void
  setDraftSuiteId: (value: string) => void
  setDraftTargetId: (value: string) => void
  setDraftVersion: (value: string) => void
  getDurationText: (run: EvalRun) => string
  getDurationValue: (run: EvalRun) => number | null
  formatTriggerTime: (value?: string | null) => string
  getRunResultMetrics: (run: EvalRun) => { perfect: number; hallucination: number; noRecall: number }
  statusLabel: (status: string) => string
  statusIconClass: (status: string) => string
  onRunEval: () => void
  onOpenTraceRun: (runId: string) => void
  onOpenDiagnosis: (run: EvalRun) => void
  onDeleteRun: (run: EvalRun) => void
  onRetryRun?: (run: EvalRun) => void
}

export function EvalRunsSection({
  suites,
  targets,
  sandboxes,
  pagedRuns,
  runsPageSize,
  runsTotal,
  runsPage,
  runsTotalPages,
  draftSuiteId,
  draftTargetId,
  draftVersion,
  searchText,
  suiteNameMap,
  targetNameMap,
  runEvalPending,
  liveRunId,
  setRunsPage,
  setSearchText,
  setDraftSuiteId,
  setDraftTargetId,
  setDraftVersion,
  getDurationText,
  getDurationValue,
  formatTriggerTime,
  getRunResultMetrics,
  statusLabel,
  statusIconClass,
  onRunEval,
  onOpenTraceRun,
  onOpenDiagnosis,
  onDeleteRun,
  onRetryRun
}: EvalRunsSectionProps) {
  return (
    <div className="panel-frame scheduling-panel-shell">
      <div className="asset-toolbar">
        <div className="asset-toolbar-left">
          <SearchInput
            value={searchText}
            onChange={setSearchText}
            placeholder="搜索 Run ID / 状态..."
            className="eval-search-box"
          />
          <SuiteSelect
            className="asset-filter-select"
            value={draftSuiteId}
            onChange={setDraftSuiteId}
            options={suites.map((s) => ({ label: s.name, value: s.id }))}
            placeholder="选择测试集"
          />
          <UiSelect className="asset-filter-select" value={draftTargetId} onChange={setDraftTargetId} options={targets.map((t) => ({ label: t.name, value: t.id }))} placeholder="选择目标环境" />
          <UiSelect
            className="asset-filter-select sandbox-mode-select"
            menuClassName="sandbox-mode-menu"
            value={draftVersion}
            onChange={setDraftVersion}
            disabled={!draftTargetId}
            options={[
              ...sandboxes
                .filter((sb) => sb.status === 'ACTIVE' && sb.target_id === draftTargetId && (!draftSuiteId || sb.suite_id === draftSuiteId))
                .map((sb) => ({ label: `🔗 ${sb.target_name || sb.target_id} (spaceId: ${sb.space_id})`, value: sb.space_id }))
            ]}
            placeholder="选择评测沙箱"
          />
        </div>
        <div className="asset-toolbar-right">
          <button
            className="btn btn-primary"
            style={{ padding: '6px 16px', borderRadius: 6, fontWeight: 600, fontSize: 13 }}
            disabled={!draftSuiteId || !draftTargetId || !draftVersion || runEvalPending}
            onClick={onRunEval}
          >
            <i className="fa-solid fa-rocket" style={{ marginRight: 6 }} /> 发起评测
          </button>
        </div>
      </div>

      <div className="panel-body">
      <div className="table-scroll" style={{ marginTop: 16 }}>
        <table className="history-dense-table scheduling-dense-table scheduling-run-table">
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: '12px 16px', width: 60 }}>状态</th>
              <th style={{ textAlign: 'left', padding: '12px 16px', width: '25%' }}>Run ID</th>
              <th style={{ textAlign: 'left', padding: '12px 16px', width: '22%' }}>任务信息</th>
              <th style={{ textAlign: 'left', padding: '12px 16px', width: '22%' }}>评测结果</th>
              <th style={{ textAlign: 'left', padding: '12px 16px', width: '18%' }}>时间摘要</th>
              <th style={{ textAlign: 'left', padding: '12px 16px', width: 100 }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {pagedRuns.map((run) => (
              <tr key={run.id} className="scheduling-run-row">
                <td style={{ padding: '12px 16px' }} className="run-status-cell">
                  <span title={statusLabel(run.status)}>
                    <i className={statusIconClass(run.status)} />
                  </span>
                </td>
                <td style={{ padding: '12px 16px' }} className="monitor-cell-mono">
                  <button className="run-id-link" onClick={() => onOpenTraceRun(run.id)}>
                    {run.run_id}
                  </button>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div className="run-task-info">
                    <div className="run-task-suite">
                      <i className="fa-regular fa-folder-open" /> 测试集: {suiteNameMap[run.suite_id] || '-'}
                    </div>
                    <div className="run-task-target">
                      <i className="fa-solid fa-server" /> 环境: {targetNameMap[run.target_id] || '-'}
                    </div>
                    <div className="run-task-sandbox" style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                      <i className="fa-solid fa-box-archive" /> 沙箱: {run.target_system_version || '未知'}
                    </div>
                  </div>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', borderRadius: '12px', fontSize: '12px', fontWeight: 600, background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0' }} title="Perfect">
                      <i className="fa-solid fa-check-circle" style={{ fontSize: '10px' }} /> {getRunResultMetrics(run).perfect}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', borderRadius: '12px', fontSize: '12px', fontWeight: 600, background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca' }} title="Hallucination">
                      <i className="fa-solid fa-ghost" style={{ fontSize: '10px' }} /> {getRunResultMetrics(run).hallucination}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', borderRadius: '12px', fontSize: '12px', fontWeight: 600, background: '#fffbeb', color: '#d97706', border: '1px solid #fde68a' }} title="No Recall">
                      <i className="fa-solid fa-magnifying-glass-minus" style={{ fontSize: '10px' }} /> {getRunResultMetrics(run).noRecall}
                    </span>
                  </div>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div className="run-time-summary">
                    <div className="run-trigger-time">
                      <i className="fa-regular fa-clock" /> {formatTriggerTime(run.started_at || run.created_at)}
                    </div>
                    <div className={`run-duration-text ${getDurationValue(run) !== null && getDurationValue(run)! > 300 ? 'duration-warn' : ''}`}>
                      <i className="fa-solid fa-stopwatch" /> {getDurationText(run)}
                      {getDurationValue(run) !== null && getDurationValue(run)! > 300 ? <i className="fa-solid fa-triangle-exclamation" style={{ marginLeft: 4 }} title="耗时较长" /> : null}
                    </div>
                  </div>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-start' }}>
                    {onRetryRun && run.status === 'FAILED' && (
                      <button 
                        onClick={() => onRetryRun(run)}
                        title="重新评测"
                        style={{ width: '32px', height: '32px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = '#3b82f6'; e.currentTarget.style.borderColor = '#bfdbfe'; e.currentTarget.style.background = '#eff6ff' }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = '#64748b'; e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#fff' }}
                      >
                        <i className="fa-solid fa-rotate-right" />
                      </button>
                    )}
                    <button 
                      onClick={() => onOpenDiagnosis(run)}
                      title="诊断分析"
                      style={{ width: '32px', height: '32px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = '#3b82f6'; e.currentTarget.style.borderColor = '#bfdbfe'; e.currentTarget.style.background = '#eff6ff' }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = '#64748b'; e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#fff' }}
                    >
                      <i className="fa-solid fa-microscope" />
                    </button>
                    <button 
                      onClick={() => onDeleteRun(run)}
                      title="删除评测"
                      style={{ width: '32px', height: '32px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.borderColor = '#fecaca'; e.currentTarget.style.background = '#fef2f2' }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = '#64748b'; e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#fff' }}
                    >
                      <i className="fa-solid fa-trash" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {Array.from({ length: Math.max(0, runsPageSize - pagedRuns.length) }).map((_, index) => (
              <tr key={`placeholder-${index}`} className="scheduling-run-row scheduling-run-row-placeholder">
                <td style={{ padding: '12px 16px' }} />
                <td style={{ padding: '12px 16px' }} />
                <td style={{ padding: '12px 16px' }} />
                <td style={{ padding: '12px 16px' }} />
                <td style={{ padding: '12px 16px' }} />
                <td style={{ padding: '12px 16px' }} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel-pager">
        <span>共 {runsTotal} 条</span>
        <div className="panel-pager-right">
          <button className="btn btn-ghost btn-sm" disabled={runsPage <= 1} onClick={() => setRunsPage((v) => Math.max(1, v - 1))}>
            <i className="fa-solid fa-chevron-left" />
          </button>
          <span className="panel-page-num">{runsPage}/{runsTotalPages}</span>
          <button className="btn btn-ghost btn-sm" disabled={runsPage >= runsTotalPages} onClick={() => setRunsPage((v) => Math.min(runsTotalPages, v + 1))}>
            <i className="fa-solid fa-chevron-right" />
          </button>
        </div>
      </div>
      <input type="hidden" value={liveRunId} readOnly />
      </div>
    </div>
  )
}
