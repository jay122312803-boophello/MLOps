import { useState } from 'react'
import { AssetCenter } from './pages/AssetCenter'
import { SchedulingCenter } from './pages/SchedulingCenter'
import { Dashboard } from './pages/Dashboard'
import { useEvalPlatform } from './services/evalService'
import { MainLayout } from './layouts/MainLayout'

function App() {
  const [activeMenu, setActiveMenu] = useState<'总览大屏' | '调度中心' | '评测资源' | null>('调度中心')
  const [assetSection, setAssetSection] = useState<'测试集' | '目标环境'>('测试集')
  const [scheduleSection, setScheduleSection] = useState<'解析与分块' | '检索与回答' | '沙箱管理'>('检索与回答')
  const [selectedSuite, setSelectedSuite] = useState('')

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
    deleteSandbox,
    createParseRun,
    sandboxesQuery,
    parseRunsQuery,
    useSuiteQas,
    useSuiteDocs
  } = useEvalPlatform()

  const suiteQasQuery = useSuiteQas(selectedSuite)
  const suiteDocsQuery = useSuiteDocs(selectedSuite)

  return (
    <MainLayout
      activeMenu={activeMenu}
      setActiveMenu={setActiveMenu}
      assetSection={assetSection}
      setAssetSection={setAssetSection}
      scheduleSection={scheduleSection}
      setScheduleSection={setScheduleSection}
    >
      {activeMenu === '评测资源' ? (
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
          suiteDocsQuery={suiteDocsQuery}
          assetSection={assetSection}
          onSelectedSuiteIdChange={setSelectedSuite}
        />
      ) : null}

      {activeMenu === '调度中心' ? (
        <SchedulingCenter
          suites={suitesQuery.data || []}
          targets={targetsQuery.data || []}
          runs={runsQuery.data || []}
          sandboxes={sandboxesQuery.data || []}
          parseRuns={parseRunsQuery.data || []}
          runEval={runEval}
          deleteRun={deleteRun}
          deleteSandbox={deleteSandbox}
          createParseRun={createParseRun}
          scheduleSection={scheduleSection}
          onOpenTraceRun={() => {
            setActiveMenu('调度中心')
          }}
        />
      ) : null}

      {activeMenu === '总览大屏' ? <Dashboard /> : null}
    </MainLayout>
  )
}

export default App
