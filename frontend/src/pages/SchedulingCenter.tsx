import { useEffect, useMemo, useState } from 'react'
import type { UseMutationResult } from '@tanstack/react-query'
import type { EvalRun, TargetConfig, TestSuite } from '../types/eval'
import { SandboxDrawer } from '../components/SandboxDrawer'
import { ParseDrawer } from '../components/ParseDrawer'
import { RunDiagnosisDrawer } from '../components/RunDiagnosisDrawer'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { SandboxManagementSection } from '../components/scheduling/SandboxManagementSection'
import { ParseRunsSection } from '../components/scheduling/ParseRunsSection'
import { EvalRunsSection } from '../components/scheduling/EvalRunsSection'
import { formatTriggerTime, getDurationText, getDurationValue, getRunResultMetrics, statusIconClass, statusLabel } from '../components/scheduling/schedulingUtils'

type SchedulingCenterProps = {
  suites: TestSuite[]
  targets: TargetConfig[]
  runs: EvalRun[]
  sandboxes: any[]
  parseRuns: any[]
  runEval: UseMutationResult<{ run_id: string; task_id: string }, Error, { suite_id: string; target_id: string; target_system_version?: string }, unknown>
  deleteRun: UseMutationResult<{ ok: boolean }, Error, { run_id: string }, unknown>
  retryRun: UseMutationResult<{ ok: boolean; task_id: string; run_id: string }, Error, { run_id: string }, unknown>
  syncSandbox: UseMutationResult<{ ok: boolean; status: string }, Error, { sandbox_id: string }, unknown>
  deleteSandbox: UseMutationResult<{ ok: boolean }, Error, { sandbox_id: string }, unknown>
  createParseRun: UseMutationResult<any, Error, { suite_id: string; target_id: string; background?: boolean }, unknown>
  deleteParseRun: UseMutationResult<{ ok: boolean }, Error, { run_id: string }, unknown>
  onOpenTraceRun: (runId: string) => void
  scheduleSection?: '解析与分块' | '检索与回答' | '沙箱管理'
  refetchRuns?: () => void
  refetchParseRuns?: () => void
  refetchSandboxes?: () => void
}


export function SchedulingCenter({
  suites,
  targets,
  runs,
  sandboxes,
  parseRuns,
  runEval,
  deleteRun,
  retryRun,
  syncSandbox,
  deleteSandbox,
  createParseRun,
  deleteParseRun,
  onOpenTraceRun,
  scheduleSection = '检索与回答',
  refetchRuns,
  refetchParseRuns,
  refetchSandboxes
}: SchedulingCenterProps) {
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string
    description: string
    details?: Array<{ label: string; value: string }>
    onConfirm: () => void
  } | null>(null)
  const [searchText, setSearchText] = useState('')
  const [runsPage, setRunsPage] = useState(1)
  const [draftSuiteId, setDraftSuiteId] = useState('')
  const [draftTargetId, setDraftTargetId] = useState('')
  const [draftVersion, setDraftVersion] = useState('new')
  const [liveRunId, setLiveRunId] = useState('')
  const [showLiveDrawer, setShowLiveDrawer] = useState(false)
  const [liveDrawerTab, setLiveDrawerTab] = useState<'overview' | 'diagnostic'>('overview')

  const [showParseDrawer, setShowParseDrawer] = useState(false)
  const [activeParseRunId, setActiveParseRunId] = useState('')
  const [autoStartParseRunId, setAutoStartParseRunId] = useState('')
  const [optimisticRun, setOptimisticRun] = useState<{ id: string; run_id: string; status: string; created_at: string } | null>(null)

  const [showSandboxDrawer, setShowSandboxDrawer] = useState(false)
  const [activeSandboxId, setActiveSandboxId] = useState('')

  const [parseSearchText, setParseSearchText] = useState('')

  const allRuns = useMemo(() => {
    if (!optimisticRun) return runs
    const exists = runs.some((item) => item.id === optimisticRun.id)
    if (exists) return runs
    return [
      {
        id: optimisticRun.id,
        run_id: optimisticRun.run_id,
        suite_id: '',
        target_id: '',
        status: optimisticRun.status,
        created_at: optimisticRun.created_at,
        started_at: optimisticRun.created_at,
        ended_at: null
      } as EvalRun,
      ...runs
    ]
  }, [runs, optimisticRun])

  const filteredRuns = useMemo(() => {
    const keyword = searchText.trim().toLowerCase()
    if (!keyword) return allRuns
    return (allRuns || []).filter((run) => {
      const runId = run.run_id?.toLowerCase() || ''
      const status = run.status?.toLowerCase() || ''
      return runId.includes(keyword) || status.includes(keyword)
    })
  }, [allRuns, searchText])
  const runsPageSize = 6
  const runsTotal = filteredRuns.length
  const runsTotalPages = Math.max(1, Math.ceil(runsTotal / runsPageSize))
  const pagedRuns = useMemo(() => {
    const start = (runsPage - 1) * runsPageSize
    return filteredRuns.slice(start, start + runsPageSize)
  }, [filteredRuns, runsPage])
  const suiteNameMap = useMemo(() => {
    return Object.fromEntries(suites.map((item) => [item.id, item.name]))
  }, [suites])
  const targetNameMap = useMemo(() => {
    return Object.fromEntries(targets.map((item) => [item.id, item.name]))
  }, [targets])

  const latestRun = runs[0]
  const activeRun = useMemo(
    () => allRuns.find((item) => item.id === liveRunId) || null,
    [allRuns, liveRunId]
  )

  useEffect(() => {
    if (optimisticRun && runs.some((item) => item.id === optimisticRun.id)) {
      setOptimisticRun(null)
    }
  }, [runs, optimisticRun])

  useEffect(() => {
    if (!liveRunId && latestRun) {
      setLiveRunId(latestRun.id)
    }
  }, [latestRun, liveRunId])

  useEffect(() => {
    setRunsPage(1)
  }, [searchText])

  useEffect(() => {
    if (runsPage > runsTotalPages) {
      setRunsPage(runsTotalPages)
    }
  }, [runsPage, runsTotalPages])

  useEffect(() => {
    if (scheduleSection === '检索与回答') refetchRuns?.()
    if (scheduleSection === '解析与分块') refetchParseRuns?.()
    if (scheduleSection === '沙箱管理') refetchSandboxes?.()
  }, [scheduleSection, refetchRuns, refetchParseRuns, refetchSandboxes])

  const [sandboxSearchText, setSandboxSearchText] = useState('')
  const [sandboxStatusFilter, setSandboxStatusFilter] = useState('all')

  const filteredSandboxes = useMemo(() => {
    return (sandboxes || []).filter(sb => {
      const matchText = sandboxSearchText ? ((sb.id || '').includes(sandboxSearchText) || (sb.space_id || '').includes(sandboxSearchText) || (targetNameMap[sb.target_id] || '').includes(sandboxSearchText)) : true
      const matchStatus = sandboxStatusFilter === 'all' ? true : sb.status === sandboxStatusFilter
      return matchText && matchStatus
    })
  }, [sandboxes, sandboxSearchText, sandboxStatusFilter, targetNameMap])

  const filteredParseRuns = useMemo(() => {
    if (!parseSearchText.trim()) return parseRuns
    const keyword = parseSearchText.trim()
    return (parseRuns || []).filter((pr) =>
      pr.id.includes(keyword) ||
      (pr.suite_name || '').includes(keyword) ||
      (pr.target_name || '').includes(keyword)
    )
  }, [parseRuns, parseSearchText])

  if (scheduleSection === '沙箱管理') {
    return (
      <div className="panel-canvas">
        <SandboxManagementSection
          sandboxes={sandboxes}
          filteredSandboxes={filteredSandboxes}
          targetNameMap={targetNameMap}
          suiteNameMap={suiteNameMap}
          sandboxSearchText={sandboxSearchText}
          sandboxStatusFilter={sandboxStatusFilter}
          setSandboxSearchText={setSandboxSearchText}
          setSandboxStatusFilter={setSandboxStatusFilter}
          syncSandboxPending={syncSandbox.isPending}
          deleteSandboxPending={deleteSandbox.isPending}
          onSyncSandbox={(sandboxId) => syncSandbox.mutate({ sandbox_id: sandboxId })}
          onOpenSandboxDetail={(sandboxId) => {
            setActiveSandboxId(sandboxId)
            setShowSandboxDrawer(true)
          }}
          onDeleteSandbox={(sandboxId) => {
            setConfirmDialog({
              title: '删除沙箱',
              description: '删除后该沙箱将不可恢复。',
              details: [{ label: '沙箱 ID', value: sandboxId }],
              onConfirm: () => {
                deleteSandbox.mutate({ sandbox_id: sandboxId })
              }
            })
          }}
        />

        <SandboxDrawer
          open={showSandboxDrawer}
          onClose={() => setShowSandboxDrawer(false)}
          sandboxId={activeSandboxId}
          sandboxes={sandboxes}
          targetNameMap={targetNameMap}
          suiteNameMap={suiteNameMap}
        />
        <ConfirmDialog
          open={!!confirmDialog}
          title={confirmDialog?.title || ''}
          description={confirmDialog?.description || ''}
          details={confirmDialog?.details || []}
          confirmText="确认删除"
          danger
          pending={deleteRun.isPending || deleteSandbox.isPending || deleteParseRun.isPending}
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            if (!confirmDialog) return
            confirmDialog.onConfirm()
            setConfirmDialog(null)
          }}
        />
      </div>
    )
  }

  if (scheduleSection === '解析与分块') {
    return (
      <div className="panel-canvas">
        <ParseRunsSection
          suites={suites}
          targets={targets}
          parseRuns={filteredParseRuns}
          draftSuiteId={draftSuiteId}
          draftTargetId={draftTargetId}
          setDraftSuiteId={setDraftSuiteId}
          setDraftTargetId={setDraftTargetId}
          parseSearchText={parseSearchText}
          setParseSearchText={setParseSearchText}
          createParsePending={createParseRun.isPending}
          deleteParsePending={deleteParseRun.isPending}
          onCreateParse={() => {
            if (!draftSuiteId || !draftTargetId) return alert('请先选择测试集和目标环境')
            createParseRun.mutate(
              { suite_id: draftSuiteId, target_id: draftTargetId, background: false },
              {
                onSuccess: (data) => {
                  if (!data?.id) return
                  setActiveParseRunId(data.id)
                  setAutoStartParseRunId(data.id)
                  setShowParseDrawer(true)
                }
              }
            )
          }}
          onDeleteParseRun={(runId) => {
            setConfirmDialog({
              title: '删除解析任务',
              description: '删除后该任务记录将被移除，无法恢复。',
              details: [{ label: '任务 ID', value: runId }],
              onConfirm: () => {
                deleteParseRun.mutate({ run_id: runId })
              }
            })
          }}
          onOpenParseSnapshot={(runId) => {
            setActiveParseRunId(runId)
            setAutoStartParseRunId('')
            setShowParseDrawer(true)
          }}
        />

        <ParseDrawer
          open={showParseDrawer}
          onClose={() => {
            setShowParseDrawer(false)
            setAutoStartParseRunId('')
          }}
          runId={activeParseRunId}
          autoStart={!!activeParseRunId && activeParseRunId === autoStartParseRunId}
          onAutoStartConsumed={() => setAutoStartParseRunId('')}
        />
        <ConfirmDialog
          open={!!confirmDialog}
          title={confirmDialog?.title || ''}
          description={confirmDialog?.description || ''}
          details={confirmDialog?.details || []}
          confirmText="确认删除"
          danger
          pending={deleteRun.isPending || deleteSandbox.isPending || deleteParseRun.isPending}
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            if (!confirmDialog) return
            confirmDialog.onConfirm()
            setConfirmDialog(null)
          }}
        />
      </div>
    )
  }

  return (
    <div className="panel-canvas">
      <EvalRunsSection
        suites={suites}
        targets={targets}
        sandboxes={sandboxes}
        pagedRuns={pagedRuns}
        runsPageSize={runsPageSize}
        runsTotal={runsTotal}
        runsPage={runsPage}
        runsTotalPages={runsTotalPages}
        draftSuiteId={draftSuiteId}
        draftTargetId={draftTargetId}
        draftVersion={draftVersion}
        searchText={searchText}
        suiteNameMap={suiteNameMap}
        targetNameMap={targetNameMap}
        runEvalPending={runEval.isPending}
        liveRunId={liveRunId}
        setRunsPage={setRunsPage}
        setSearchText={setSearchText}
        setDraftSuiteId={setDraftSuiteId}
        setDraftTargetId={setDraftTargetId}
        setDraftVersion={setDraftVersion}
        getDurationText={getDurationText}
        getDurationValue={getDurationValue}
        formatTriggerTime={formatTriggerTime}
        getRunResultMetrics={getRunResultMetrics}
        statusLabel={statusLabel}
        statusIconClass={statusIconClass}
        onOpenTraceRun={onOpenTraceRun}
        onRunEval={() => {
          runEval.mutate(
            { suite_id: draftSuiteId, target_id: draftTargetId, target_system_version: draftVersion },
            {
              onSuccess: (data) => {
                setOptimisticRun({
                  id: data.run_id,
                  run_id: data.run_id.substring(0, 8),
                  status: 'PENDING',
                  created_at: new Date().toISOString()
                })
              }
            }
          )
        }}
        onOpenDiagnosis={(run) => {
          setLiveRunId(run.id)
          setLiveDrawerTab(run.status === 'COMPLETED' || run.status === 'FAILED' ? 'diagnostic' : 'overview')
          setShowLiveDrawer(true)
        }}
        onDeleteRun={(run) => {
          setConfirmDialog({
            title: '删除评测记录',
            description: '删除后该记录及其关联快照会被移除，无法恢复。',
            details: [{ label: '任务 ID', value: run.id }],
            onConfirm: () => {
              deleteRun.mutate(
                { run_id: run.id },
                {
                  onSuccess: () => {
                    if (liveRunId === run.id) {
                      setShowLiveDrawer(false)
                      setLiveRunId('')
                    }
                  }
                }
              )
            }
          })
        }}
        onRetryRun={(run) => {
          retryRun.mutate({ run_id: run.id }, {
            onSuccess: () => {
              setOptimisticRun({
                id: run.id,
                run_id: run.run_id,
                status: 'PENDING',
                created_at: run.created_at || new Date().toISOString()
              })
              setLiveRunId(run.id)
              setLiveDrawerTab('overview')
              setShowLiveDrawer(true)
            }
          })
        }}
      />

      <RunDiagnosisDrawer
        open={showLiveDrawer}
        onClose={() => setShowLiveDrawer(false)}
        run={activeRun}
        initialTab={liveDrawerTab}
      />
      <ConfirmDialog
        open={!!confirmDialog}
        title={confirmDialog?.title || ''}
        description={confirmDialog?.description || ''}
        details={confirmDialog?.details || []}
        confirmText="确认删除"
        danger
        pending={deleteRun.isPending || deleteSandbox.isPending || deleteParseRun.isPending}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => {
          if (!confirmDialog) return
          confirmDialog.onConfirm()
          setConfirmDialog(null)
        }}
      />
    </div>
  )
}
