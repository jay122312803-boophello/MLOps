import { UiSelect } from '../UiSelect'

type SuiteSelectProps = {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
  className?: string
}

export function SuiteSelect({
  value,
  onChange,
  options,
  placeholder = '全部测试集',
  className = 'asset-filter-select'
}: SuiteSelectProps) {
  return (
    <UiSelect
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      className={className}
    />
  )
}
