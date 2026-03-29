import { useEffect, useMemo, useState } from 'react'
import { AssetCenter } from './pages/AssetCenter'
import { SchedulingCenter } from './pages/SchedulingCenter'
import { TraceLogs } from './pages/TraceLogs'
import { useEvalPlatform } from './hooks/useEvalPlatform'

function App() {
  const [activeMenu, setActiveMenu] = useState<'总览大屏' | '资产中心' | '调度中心' | '快照日志'>('调度中心')
  const [assetSection, setAssetSection] = useState<'测试集' | '目标环境'>('测试集')
  const [selectedSuite, setSelectedSuite] = useState('')
  const [selectedTarget, setSelectedTarget] = useState('')
  const [selectedRun, setSelectedRun] = useState('')

  const {
    suitesQuery,
    targetsQuery,
    runsQuery,
    createSuite,
    createTarget,
    createGoldenQa,
    updateGoldenQa,
    deleteGoldenQa,
    updateTarget,
    deleteTarget,
    pingTarget,
    runEval,
    deleteRun,
    useSuiteQas,
    useRunSnapshots
  } = useEvalPlatform()

  const suiteQasQuery = useSuiteQas(selectedSuite)
  const snapshotsQuery = useRunSnapshots(selectedRun)

  useEffect(() => {
    if (selectedRun) return
    const latest = runsQuery.data?.[0]
    if (latest) setSelectedRun(latest.id)
  }, [runsQuery.data, selectedRun])

  const selectedRunObj = useMemo(
    () => (runsQuery.data || []).find((item) => item.id === selectedRun),
    [runsQuery.data, selectedRun]
  )
  const traceQasQuery = useSuiteQas(selectedRunObj?.suite_id || '')

  const menuItems = [
    { key: '总览大屏' as const, icon: 'fa-solid fa-chart-line' },
    {
      key: '资产中心' as const,
      icon: 'fa-solid fa-layer-group',
      children: [
        { key: '测试集' as const, icon: 'fa-regular fa-rectangle-list' },
        { key: '目标环境' as const, icon: 'fa-solid fa-plug-circle-bolt' }
      ]
    },
    { key: '调度中心' as const, icon: 'fa-solid fa-robot' },
    { key: '快照日志' as const, icon: 'fa-solid fa-file-lines' }
  ]

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <i className="fa-solid fa-cubes-stacked" />
          <span>MLOps Eval</span>
        </div>
        <div className="menu">
          {menuItems.map((item) => (
            <div key={item.key}>
              <div
                className={`menu-item ${activeMenu === item.key ? 'active' : ''}`}
                onClick={() => setActiveMenu(item.key)}
              >
                <i className={item.icon} />
                <span>{item.key}</span>
              </div>
              {item.key === '资产中心' && activeMenu === '资产中心' ? (
                <div className="submenu">
                  {item.children?.map((sub) => (
                    <div
                      key={sub.key}
                      className={`submenu-item ${assetSection === sub.key ? 'active' : ''}`}
                      onClick={() => {
                        setActiveMenu('资产中心')
                        setAssetSection(sub.key)
                      }}
                    >
                      <i className={sub.icon} />
                      <span>{sub.key}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="user-panel">
          <div className="avatar">A</div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Admin</div>
            <div style={{ color: 'var(--text-sub)', fontSize: 12 }}>评估平台管理员</div>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="top-header">
          <div className="top-header-inner">
            <div className="breadcrumb">
              <span>MLOps Eval</span>
              <span>/</span>
              <span className="current">{activeMenu}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button className="btn btn-ghost"><i className="fa-regular fa-bell" /></button>
              <button className="btn btn-ghost"><i className="fa-regular fa-square-check" /></button>
              <button className="btn btn-ghost"><i className="fa-solid fa-right-from-bracket" /></button>
            </div>
          </div>
        </header>

        <section className="scroll-view">
          <div className="scroll-inner">
            {activeMenu === '资产中心' ? (
              <AssetCenter
                suites={suitesQuery.data || []}
                targets={targetsQuery.data || []}
                createSuite={createSuite}
                createTarget={createTarget}
                createGoldenQa={createGoldenQa}
                updateGoldenQa={updateGoldenQa}
                deleteGoldenQa={deleteGoldenQa}
                updateTarget={updateTarget}
                deleteTarget={deleteTarget}
                pingTarget={pingTarget}
                suiteQasQuery={suiteQasQuery}
                assetSection={assetSection}
                onSelectedSuiteIdChange={setSelectedSuite}
              />
            ) : null}

            {activeMenu === '调度中心' ? (
              <SchedulingCenter
                suites={suitesQuery.data || []}
                targets={targetsQuery.data || []}
                runs={runsQuery.data || []}
                runEval={runEval}
                deleteRun={deleteRun}
                selectedSuiteId={selectedSuite}
                selectedTargetId={selectedTarget}
                onSelectedSuiteIdChange={setSelectedSuite}
                onSelectedTargetIdChange={setSelectedTarget}
                onOpenTraceRun={(runId) => {
                  setSelectedRun(runId)
                  setActiveMenu('快照日志')
                }}
              />
            ) : null}

            {activeMenu === '快照日志' ? (
              <TraceLogs
                runs={runsQuery.data || []}
                selectedRunId={selectedRun}
                onSelectedRunIdChange={setSelectedRun}
                snapshotsQuery={snapshotsQuery}
                suiteQasQuery={traceQasQuery}
              />
            ) : null}

            {activeMenu === '总览大屏' ? (
              <div className="panel-canvas">
                <div className="panel-frame">
                  <div className="page-head">
                    <div className="page-head-left">
                      <div className="page-title-row">
                        <h1 className="page-title">总览大屏</h1>
                      </div>
                      <div style={{ color: 'var(--text-sub)', fontSize: 14 }}>总览页面用于承载漏斗、趋势、质量评分等聚合指标（当前为预留位）</div>
                    </div>
                  </div>
                  <div className="empty-state">
                    <div className="empty-icon"><i className="fa-solid fa-chart-pie" /></div>
                    指标总览模块预留中
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
