import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { GoldenQA } from '../types/eval'

type QaModalProps = {
  open: boolean
  onClose: () => void
  qa: GoldenQA | null
  onSave: (payload: { query: string; expected_answer: string; reference_context?: string }) => void
  isPending: boolean
}

export function QaModal({ open, onClose, qa, onSave, isPending }: QaModalProps) {
  const [qaQuery, setQaQuery] = useState('')
  const [qaAnswer, setQaAnswer] = useState('')
  const [qaReferenceContext, setQaReferenceContext] = useState('')

  useEffect(() => {
    if (open) {
      if (qa) {
        setQaQuery(qa.query)
        setQaAnswer(qa.expected_answer)
        setQaReferenceContext(qa.reference_context || '')
      } else {
        setQaQuery('')
        setQaAnswer('')
        setQaReferenceContext('')
      }
    }
  }, [open, qa])

  if (!open) return null

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>{qa ? '编辑 QA' : '单条添加 QA'}</span>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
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
          <button className="btn btn-outline" onClick={onClose}>取消</button>
          <button
            className="btn btn-primary"
            disabled={!qaQuery.trim() || !qaAnswer.trim() || isPending}
            onClick={() => onSave({ query: qaQuery, expected_answer: qaAnswer, reference_context: qaReferenceContext || undefined })}
          >
            保存
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
