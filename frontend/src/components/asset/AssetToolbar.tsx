import { UiSelect } from '../UiSelect'
import { SearchInput } from '../shared/SearchInput'
import { SuiteSelect } from '../shared/SuiteSelect'

type AssetToolbarProps = {
  assetSection: '测试集' | '目标环境'
  assetSearchText: string
  suiteFilterMode: string
  targetFilterMode: string
  setAssetSearchText: (value: string) => void
  setSuiteFilterMode: (value: string) => void
  setTargetFilterMode: (value: string) => void
  onCreateSuite: () => void
  onCreateTarget: () => void
}

export function AssetToolbar({
  assetSection,
  assetSearchText,
  suiteFilterMode,
  targetFilterMode,
  setAssetSearchText,
  setSuiteFilterMode,
  setTargetFilterMode,
  onCreateSuite,
  onCreateTarget
}: AssetToolbarProps) {
  return (
    <div className="asset-toolbar">
      <div className="asset-toolbar-left">
        <SearchInput
          value={assetSearchText}
          onChange={setAssetSearchText}
          placeholder={assetSection === '测试集' ? '搜索测试集名称/描述' : '搜索目标环境/API URL'}
        />
        {assetSection === '测试集' ? (
          <SuiteSelect
            value={suiteFilterMode}
            onChange={setSuiteFilterMode}
            options={[
              { value: 'all', label: '全部测试集' },
              { value: 'with_description', label: '仅含描述' },
              { value: 'without_description', label: '仅无描述' }
            ]}
            placeholder="全部测试集"
          />
        ) : (
          <UiSelect
            value={targetFilterMode}
            onChange={setTargetFilterMode}
            className="asset-filter-select"
            options={[
              { value: 'all', label: '全部状态' },
              { value: 'configured', label: 'Token 已配置' },
              { value: 'not_configured', label: 'Token 未配置' }
            ]}
          />
        )}
      </div>
      <div className="asset-toolbar-right">
        {assetSection === '测试集' ? (
          <button className="btn btn-primary" onClick={onCreateSuite}>
            <i className="fa-solid fa-plus" />
            新建测试集
          </button>
        ) : (
          <button className="btn btn-primary" onClick={onCreateTarget}>
            <i className="fa-solid fa-plus" />
            新建目标环境
          </button>
        )}
      </div>
    </div>
  )
}
