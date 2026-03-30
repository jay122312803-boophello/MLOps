import { useEffect, useMemo, useRef, useState } from 'react'
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query'
import type { GoldenQA, TargetConfig, TestSuite } from '../types/eval'
import { AssetToolbar } from '../components/asset/AssetToolbar'
import { TargetListSection } from '../components/asset/TargetListSection'
import { SuiteListSection } from '../components/asset/SuiteListSection'
import { SuiteDetailSection } from '../components/asset/SuiteDetailSection'
import { AssetOverlayStack } from '../components/asset/AssetOverlayStack'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { TargetDiagnosticDrawer } from '../components/TargetDiagnosticDrawer'

type AssetCenterProps = {
  suites: TestSuite[]
  targets: TargetConfig[]
  createSuite: UseMutationResult<TestSuite, Error, { name: string; description?: string }, unknown>
  updateSuite: UseMutationResult<TestSuite, Error, { suite_id: string; name: string; description?: string }, unknown>
  deleteSuite: UseMutationResult<{ ok: boolean }, Error, { suite_id: string }, unknown>
  createTarget: UseMutationResult<TargetConfig, Error, { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  createGoldenQa: UseMutationResult<GoldenQA, Error, { suite_id: string; query: string; expected_answer: string; reference_context?: string }, unknown>
  updateGoldenQa: UseMutationResult<GoldenQA, Error, { qa_id: string; suite_id: string; query: string; expected_answer: string; reference_context?: string }, unknown>
  deleteGoldenQa: UseMutationResult<{ ok: boolean }, Error, { qa_id: string; suite_id: string }, unknown>
  uploadSuiteDoc: UseMutationResult<any, Error, { suite_id: string; file: File; overwrite?: boolean }, unknown>
  deleteSuiteDoc: UseMutationResult<{ ok: boolean }, Error, { suite_id: string; doc_id: string }, unknown>
  uploadDiagnosticProbeFile: UseMutationResult<{ token: string; filename: string; size: number }, Error, { file: File }, unknown>
  executeDiagnosticStep: UseMutationResult<any, Error, { target_id: string; step_key: string; context: Record<string, unknown>; overrides: Record<string, unknown> }, unknown>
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
  updateSuite,
  deleteSuite,
  createTarget,
  createGoldenQa,
  updateGoldenQa,
  deleteGoldenQa,
  uploadSuiteDoc,
  deleteSuiteDoc,
  uploadDiagnosticProbeFile,
  executeDiagnosticStep,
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
  const [showDiagnosticDrawer, setShowDiagnosticDrawer] = useState(false)
  const [showQaModal, setShowQaModal] = useState(false)
  const [editingSuite, setEditingSuite] = useState<TestSuite | null>(null)
  const [editingQa, setEditingQa] = useState<GoldenQA | null>(null)
  const [editingTarget, setEditingTarget] = useState<TargetConfig | null>(null)
  const [currentSuiteId, setCurrentSuiteId] = useState('')
  const [qaSearchText, setQaSearchText] = useState('')
  const [assetSearchText, setAssetSearchText] = useState('')
  const [suiteFilterMode, setSuiteFilterMode] = useState('all')
  const [targetFilterMode, setTargetFilterMode] = useState('all')
  const [suiteActiveTab, setSuiteActiveTab] = useState<'docs' | 'qa'>('qa')
  const [copiedTargetId, setCopiedTargetId] = useState('')
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string
    description: string
    details?: Array<{ label: string; value: string }>
    confirmText?: string
    danger?: boolean
    onConfirm: () => void
  } | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [qaPage, setQaPage] = useState(1)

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
    if (!file || !currentSuiteId) return
    setIsImporting(true)
    if (suiteActiveTab === 'docs') {
      const submitUpload = (overwrite = false) =>
        uploadSuiteDoc.mutate(
          { suite_id: currentSuiteId, file, overwrite },
          {
            onSuccess: (result) => showToast('success', result?.overwritten ? '测试文档已覆盖上传' : '测试文档上传成功'),
            onError: (error) => {
              const duplicateDetail = (error as any)?.response?.data?.detail
              if ((error as any)?.response?.status === 409 && duplicateDetail?.code === 'DUPLICATE_FILENAME') {
                setConfirmDialog({
                  title: '发现同名文件',
                  description: '当前测试集中已存在同名文件。确认后将覆盖原文件，取消则保持不变。',
                  details: [
                    { label: '文件名', value: duplicateDetail.filename || file.name },
                    ...(duplicateDetail.doc_id ? [{ label: '已有文档 ID', value: duplicateDetail.doc_id }] : [])
                  ],
                  confirmText: '确认覆盖',
                  danger: false,
                  onConfirm: () => {
                    setIsImporting(true)
                    submitUpload(true)
                  }
                })
                return
              }
              showToast('error', error.message)
            },
            onSettled: () => {
              setIsImporting(false)
              if (uploadInputRef.current) uploadInputRef.current.value = ''
            }
          }
        )
      submitUpload()
      return
    }
    setTimeout(() => {
      setIsImporting(false)
      if (uploadInputRef.current) uploadInputRef.current.value = ''
      showToast('error', 'QA 批量导入接口暂未接入')
    }, 300)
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
          <AssetToolbar
            assetSection={assetSection}
            assetSearchText={assetSearchText}
            suiteFilterMode={suiteFilterMode}
            targetFilterMode={targetFilterMode}
            setAssetSearchText={setAssetSearchText}
            setSuiteFilterMode={setSuiteFilterMode}
            setTargetFilterMode={setTargetFilterMode}
            onCreateSuite={() => setShowSuiteDrawer(true)}
            onCreateTarget={() => {
              setEditingTarget(null)
              setShowTargetDrawer(true)
            }}
          />
        ) : null}

        <div className="panel-body">
          {assetSection === '测试集' ? (
            currentSuiteId ? (
              <SuiteDetailSection
                currentSuite={currentSuite}
                suiteActiveTab={suiteActiveTab}
                setSuiteActiveTab={setSuiteActiveTab}
                isImporting={isImporting}
                uploadInputClick={() => uploadInputRef.current?.click()}
                docRows={docRows}
                qaSearchText={qaSearchText}
                setQaSearchText={setQaSearchText}
                qaPageRows={qaPageRows}
                qaPage={qaPage}
                qaPageSize={qaPageSize}
                qaTotal={qaTotal}
                qaTotalPages={qaTotalPages}
                setQaPage={setQaPage}
                deleteGoldenQaPending={deleteGoldenQa.isPending}
                onBack={() => {
                  setCurrentSuiteId('')
                  onSelectedSuiteIdChange('')
                }}
                onDeleteDoc={(docId) => {
                  if (!currentSuiteId) return
                  setConfirmDialog({
                    title: '删除测试文档',
                    description: '删除后该文档将被移除，无法恢复。',
                    details: [{ label: '文档 ID', value: docId }],
                    onConfirm: () => {
                      deleteSuiteDoc.mutate(
                        { suite_id: currentSuiteId, doc_id: docId },
                        {
                          onSuccess: () => showToast('success', '文档已删除'),
                          onError: (error) => showToast('error', error.message)
                        }
                      )
                    }
                  })
                }}
                onOpenCreateQa={() => {
                  setEditingQa(null)
                  setShowQaModal(true)
                }}
                onOpenEditQa={(qa) => {
                  setEditingQa(qa)
                  setShowQaModal(true)
                }}
                onDeleteQa={(qa) => {
                  setConfirmDialog({
                    title: '删除问答数据',
                    description: '删除后该问答将无法恢复。',
                    details: [{ label: '问答 ID', value: qa.id }],
                    onConfirm: () => {
                      deleteGoldenQa.mutate(
                        { qa_id: qa.id, suite_id: currentSuiteId },
                        {
                          onSuccess: () => showToast('success', 'QA 已删除'),
                          onError: (error) => showToast('error', error.message)
                        }
                      )
                    }
                  })
                }}
              />
            ) : (
              <SuiteListSection
                filteredSuites={filteredSuites}
                onEnterSuite={(suiteId) => {
                  setCurrentSuiteId(suiteId)
                  onSelectedSuiteIdChange(suiteId)
                }}
                onEditSuite={(suite) => {
                  setEditingSuite(suite)
                  setShowSuiteDrawer(true)
                }}
                onDeleteSuite={(suiteId) => {
                  setConfirmDialog({
                    title: '删除测试集',
                    description: '删除后测试集及其关联问答、运行记录将被移除，无法恢复。',
                    details: [{ label: '测试集 ID', value: suiteId }],
                    onConfirm: () => {
                      deleteSuite.mutate(
                        { suite_id: suiteId },
                        {
                          onSuccess: () => {
                            if (currentSuiteId === suiteId) {
                              setCurrentSuiteId('')
                              onSelectedSuiteIdChange('')
                            }
                            showToast('success', '测试集已删除')
                          },
                          onError: (error) => showToast('error', error.message)
                        }
                      )
                    }
                  })
                }}
              />
            )
          ) : (
            <TargetListSection
              filteredTargets={filteredTargets}
              copiedTargetId={copiedTargetId}
              pingPending={pingTarget.isPending}
              deletePending={deleteTarget.isPending}
              onCopyUrl={async (target) => {
                await navigator.clipboard.writeText(target.api_url)
                setCopiedTargetId(target.id)
                setTimeout(() => setCopiedTargetId(''), 1200)
              }}
              onEdit={(target) => {
                setEditingTarget(target)
                setShowTargetDrawer(true)
              }}
              onPing={(target) => {
                pingTarget.mutate(
                  { target_id: target.id },
                  {
                    onSuccess: (res) => showToast('success', `连通成功（HTTP ${res.status_code}）`),
                    onError: (error) => showToast('error', error.message)
                  }
                )
              }}
              onDelete={(target) => {
                setConfirmDialog({
                  title: '删除目标环境',
                  description: '删除后该目标环境将不可恢复。',
                  details: [{ label: '目标 ID', value: target.id }],
                  onConfirm: () => {
                    deleteTarget.mutate(
                      { target_id: target.id },
                      {
                        onSuccess: () => showToast('success', '目标环境已删除'),
                        onError: (error) => showToast('error', error.message)
                      }
                    )
                  }
                })
              }}
              onDiagnostic={(target) => {
                setEditingTarget(target)
                setShowDiagnosticDrawer(true)
              }}
            />
          )}
        </div>
      </div>

      <AssetOverlayStack
        showSuiteDrawer={showSuiteDrawer}
        setShowSuiteDrawer={setShowSuiteDrawer}
        editingSuite={editingSuite}
        setEditingSuite={setEditingSuite}
        createSuite={createSuite}
        updateSuite={updateSuite}
        onSelectedSuiteIdChange={onSelectedSuiteIdChange}
        showTargetDrawer={showTargetDrawer}
        setShowTargetDrawer={setShowTargetDrawer}
        editingTarget={editingTarget}
        setEditingTarget={setEditingTarget}
        createTarget={createTarget}
        updateTarget={updateTarget}
        showQaModal={showQaModal}
        setShowQaModal={setShowQaModal}
        editingQa={editingQa}
        setEditingQa={setEditingQa}
        createGoldenQa={createGoldenQa}
        updateGoldenQa={updateGoldenQa}
        currentSuiteId={currentSuiteId}
        showToast={showToast}
        toast={toast}
      />
      <ConfirmDialog
        open={!!confirmDialog}
        title={confirmDialog?.title || ''}
        description={confirmDialog?.description || ''}
        details={confirmDialog?.details || []}
        confirmText={confirmDialog?.confirmText || '确认删除'}
        danger={confirmDialog?.danger ?? true}
        pending={deleteGoldenQa.isPending || deleteTarget.isPending || deleteSuite.isPending || deleteSuiteDoc.isPending || uploadSuiteDoc.isPending}
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => {
          if (!confirmDialog) return
          confirmDialog.onConfirm()
          setConfirmDialog(null)
        }}
      />
      <TargetDiagnosticDrawer
        open={showDiagnosticDrawer}
        target={editingTarget}
        uploadingProbe={uploadDiagnosticProbeFile.isPending}
        runningStep={executeDiagnosticStep.isPending}
        onClose={() => setShowDiagnosticDrawer(false)}
        onUploadProbe={async (file) => uploadDiagnosticProbeFile.mutateAsync({ file })}
        onExecuteStep={async (payload) => executeDiagnosticStep.mutateAsync(payload)}
      />
    </div>
  )
}
