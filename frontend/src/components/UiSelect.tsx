import { useEffect, useMemo, useRef, useState } from 'react'

type UiOption = {
  value: string
  label: string
}

type UiSelectProps = {
  value: string
  options: UiOption[]
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  menuClassName?: string
  disabled?: boolean
}

export function UiSelect({
  value,
  options,
  onChange,
  placeholder = '请选择',
  className = '',
  menuClassName = '',
  disabled = false
}: UiSelectProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (!rootRef.current) return
      if (!rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const selectedLabel = useMemo(() => {
    return options.find((item) => item.value === value)?.label || ''
  }, [options, value])

  return (
    <div ref={rootRef} className={`ui-select ${open ? 'open' : ''} ${disabled ? 'disabled' : ''} ${className}`}>
      <button type="button" className="ui-select-trigger" onClick={() => !disabled && setOpen((v) => !v)} disabled={disabled}>
        <span className={`ui-select-label ${selectedLabel ? '' : 'placeholder'}`}>{selectedLabel || placeholder}</span>
        <i className="fa-solid fa-chevron-down" />
      </button>
      {open ? (
        <div className={`ui-select-menu ${menuClassName}`}>
          {options.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`ui-select-item ${item.value === value ? 'selected' : ''}`}
              onClick={() => {
                onChange(item.value)
                setOpen(false)
              }}
            >
              <span>{item.label}</span>
              {item.value === value ? <i className="fa-solid fa-check" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
