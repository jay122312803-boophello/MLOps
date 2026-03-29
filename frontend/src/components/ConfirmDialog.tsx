import { createPortal } from 'react-dom'

type ConfirmDialogProps = {
  open: boolean
  title: string
  description: string
  details?: Array<{ label: string; value: string }>
  confirmText?: string
  cancelText?: string
  danger?: boolean
  pending?: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  details = [],
  confirmText = '确认',
  cancelText = '取消',
  danger = true,
  pending = false,
  onCancel,
  onConfirm
}: ConfirmDialogProps) {
  if (!open) return null

  return createPortal(
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal confirm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header confirm-modal-header">
          <div className="confirm-modal-title-wrap">
            <span className="confirm-modal-icon">
              <i className="fa-solid fa-triangle-exclamation" />
            </span>
            <span>{title}</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div className="modal-body confirm-modal-body">
          <div className="confirm-modal-description">{description}</div>
          {details.length > 0 ? (
            <div className="confirm-modal-detail-list">
              {details.map((item) => (
                <div key={item.label} className="confirm-modal-detail-row">
                  <span className="confirm-modal-detail-label">{item.label}</span>
                  <span className="confirm-modal-detail-value">{item.value}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div className="modal-footer confirm-modal-footer">
          <button className="btn btn-outline" onClick={onCancel} disabled={pending}>{cancelText}</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={pending}>
            {danger ? <i className="fa-solid fa-trash" style={{ marginRight: 6 }} /> : null}
            {confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
