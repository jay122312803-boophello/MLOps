type SearchInputProps = {
  value: string
  onChange: (value: string) => void
  placeholder: string
  className?: string
}

export function SearchInput({ value, onChange, placeholder, className = '' }: SearchInputProps) {
  return (
    <div className={`search-box asset-search-box ${className}`.trim()}>
      <i className="fa-solid fa-magnifying-glass" style={{ color: '#94a3b8' }} />
      <input
        className="search-input"
        style={{ border: 'none', outline: 'none', width: '100%', background: 'transparent', fontSize: 13 }}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
