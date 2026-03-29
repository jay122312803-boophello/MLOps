import type { UseMutationResult } from '@tanstack/react-query'
import { createPortal } from 'react-dom'
import type { GoldenQA, TargetConfig, TestSuite } from '../../types/eval'
import { QaModal } from '../QaModal'
import { SuiteDrawer } from '../SuiteDrawer'
import { TargetDrawer } from '../TargetDrawer'

type AssetOverlayStackProps = {
  showSuiteDrawer: boolean
  setShowSuiteDrawer: (value: boolean) => void
  editingSuite: TestSuite | null
  setEditingSuite: (value: TestSuite | null) => void
  createSuite: UseMutationResult<TestSuite, Error, { name: string; description?: string }, unknown>
  updateSuite: UseMutationResult<TestSuite, Error, { suite_id: string; name: string; description?: string }, unknown>
  onSelectedSuiteIdChange: (value: string) => void
  showTargetDrawer: boolean
  setShowTargetDrawer: (value: boolean) => void
  editingTarget: TargetConfig | null
  setEditingTarget: (value: TargetConfig | null) => void
  createTarget: UseMutationResult<TargetConfig, Error, { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  updateTarget: UseMutationResult<TargetConfig, Error, { target_id: string; name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }, unknown>
  showQaModal: boolean
  setShowQaModal: (value: boolean) => void
  editingQa: GoldenQA | null
  setEditingQa: (value: GoldenQA | null) => void
  createGoldenQa: UseMutationResult<GoldenQA, Error, { suite_id: string; query: string; expected_answer: string; reference_context?: string }, unknown>
  updateGoldenQa: UseMutationResult<GoldenQA, Error, { qa_id: string; suite_id: string; query: string; expected_answer: string; reference_context?: string }, unknown>
  currentSuiteId: string
  showToast: (type: 'success' | 'error', message: string) => void
  toast: { type: 'success' | 'error'; message: string } | null
}

export function AssetOverlayStack({
  showSuiteDrawer,
  setShowSuiteDrawer,
  editingSuite,
  setEditingSuite,
  createSuite,
  updateSuite,
  onSelectedSuiteIdChange,
  showTargetDrawer,
  setShowTargetDrawer,
  editingTarget,
  setEditingTarget,
  createTarget,
  updateTarget,
  showQaModal,
  setShowQaModal,
  editingQa,
  setEditingQa,
  createGoldenQa,
  updateGoldenQa,
  currentSuiteId,
  showToast,
  toast
}: AssetOverlayStackProps) {
  return (
    <>
      <SuiteDrawer
        open={showSuiteDrawer}
        onClose={() => {
          setShowSuiteDrawer(false)
          setEditingSuite(null)
        }}
        suite={editingSuite}
        isPending={createSuite.isPending || updateSuite.isPending}
        onSave={(payload) => {
          if (editingSuite) {
            updateSuite.mutate(
              { suite_id: editingSuite.id, ...payload },
              {
                onSuccess: () => {
                  setShowSuiteDrawer(false)
                  setEditingSuite(null)
                }
              }
            )
            return
          }
          createSuite.mutate(payload, {
            onSuccess: (suite) => {
              onSelectedSuiteIdChange(suite.id)
              setShowSuiteDrawer(false)
              setEditingSuite(null)
            }
          })
        }}
      />

      <TargetDrawer
        open={showTargetDrawer}
        onClose={() => {
          setShowTargetDrawer(false)
          setEditingTarget(null)
        }}
        target={editingTarget}
        isPending={createTarget.isPending || updateTarget.isPending}
        onSave={(payload) => {
          if (editingTarget) {
            updateTarget.mutate(
              { target_id: editingTarget.id, ...payload },
              {
                onSuccess: () => {
                  setShowTargetDrawer(false)
                  setEditingTarget(null)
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
      />

      <QaModal
        open={showQaModal}
        onClose={() => setShowQaModal(false)}
        qa={editingQa}
        isPending={createGoldenQa.isPending || updateGoldenQa.isPending}
        onSave={(payload) => {
          if (editingQa) {
            updateGoldenQa.mutate(
              { qa_id: editingQa.id, suite_id: currentSuiteId, ...payload },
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
            { suite_id: currentSuiteId, ...payload },
            {
              onSuccess: () => {
                setShowQaModal(false)
                showToast('success', 'QA 已添加')
              },
              onError: (error) => showToast('error', error.message)
            }
          )
        }}
      />

      {toast
        ? createPortal(
            <div className={`toast ${toast.type === 'success' ? 'toast-success' : 'toast-error'}`}>
              <i className={`fa-solid ${toast.type === 'success' ? 'fa-circle-check' : 'fa-circle-exclamation'}`} />
              <span>{toast.message}</span>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
