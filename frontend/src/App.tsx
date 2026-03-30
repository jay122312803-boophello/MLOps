import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AssetCenter } from './pages/AssetCenter'
import { SchedulingCenter } from './pages/SchedulingCenter'
import { Dashboard } from './pages/Dashboard'
import { useEvalPlatform } from './services/evalService'
import { MainLayout } from './layouts/MainLayout'

function App() {
  const [selectedSuite, setSelectedSuite] = useState('')
  const location = useLocation()
  const schedulePollingEnabled = location.pathname.startsWith('/scheduling/')

  const {
    suitesQuery,
    targetsQuery,
    runsQuery,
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
    runEval,
    deleteRun,
    retryRun,
    syncSandbox,
    deleteSandbox,
    createParseRun,
    deleteParseRun,
    retryParseRun,
    sandboxesQuery,
    parseRunsQuery,
    useSuiteQas,
    useSuiteDocs
  } = useEvalPlatform(schedulePollingEnabled)

  const suiteQasQuery = useSuiteQas(selectedSuite)
  const suiteDocsQuery = useSuiteDocs(selectedSuite)

  useEffect(() => {
    if (location.pathname.startsWith('/asset')) {
      suitesQuery.refetch()
      targetsQuery.refetch()
      return
    }
    if (location.pathname === '/scheduling/eval') {
      sandboxesQuery.refetch()
    }
  }, [location.pathname, suitesQuery, targetsQuery, sandboxesQuery])

  return (
    <MainLayout>
      <Routes>
        <Route path="/" element={<Navigate to="/scheduling/eval" replace />} />
        
        <Route path="/dashboard" element={<Dashboard />} />

        <Route path="/scheduling/parse" element={
          <SchedulingCenter
            suites={suitesQuery.data || []}
            targets={targetsQuery.data || []}
            runs={runsQuery.data || []}
            sandboxes={sandboxesQuery.data || []}
            parseRuns={parseRunsQuery.data || []}
            runEval={runEval}
            deleteRun={deleteRun}
            retryRun={retryRun}
            syncSandbox={syncSandbox}
            deleteSandbox={deleteSandbox}
            createParseRun={createParseRun}
            deleteParseRun={deleteParseRun}
            scheduleSection="解析与分块"
            refetchRuns={runsQuery.refetch}
            refetchParseRuns={parseRunsQuery.refetch}
            refetchSandboxes={sandboxesQuery.refetch}
            onOpenTraceRun={() => {}}
          />
        } />
        <Route path="/scheduling/eval" element={
          <SchedulingCenter
            suites={suitesQuery.data || []}
            targets={targetsQuery.data || []}
            runs={runsQuery.data || []}
            sandboxes={sandboxesQuery.data || []}
            parseRuns={parseRunsQuery.data || []}
            runEval={runEval}
            deleteRun={deleteRun}
            retryRun={retryRun}
            syncSandbox={syncSandbox}
            deleteSandbox={deleteSandbox}
            createParseRun={createParseRun}
            deleteParseRun={deleteParseRun}
            scheduleSection="检索与回答"
            refetchRuns={runsQuery.refetch}
            refetchParseRuns={parseRunsQuery.refetch}
            refetchSandboxes={sandboxesQuery.refetch}
            onOpenTraceRun={() => {}}
          />
        } />
        <Route path="/scheduling/sandbox" element={
          <SchedulingCenter
            suites={suitesQuery.data || []}
            targets={targetsQuery.data || []}
            runs={runsQuery.data || []}
            sandboxes={sandboxesQuery.data || []}
            parseRuns={parseRunsQuery.data || []}
            runEval={runEval}
            deleteRun={deleteRun}
            retryRun={retryRun}
            syncSandbox={syncSandbox}
            deleteSandbox={deleteSandbox}
            createParseRun={createParseRun}
            deleteParseRun={deleteParseRun}
            scheduleSection="沙箱管理"
            refetchRuns={runsQuery.refetch}
            refetchParseRuns={parseRunsQuery.refetch}
            refetchSandboxes={sandboxesQuery.refetch}
            onOpenTraceRun={() => {}}
          />
        } />

        <Route path="/asset/suite" element={
          <AssetCenter
            suites={suitesQuery.data || []}
            targets={targetsQuery.data || []}
            createSuite={createSuite}
            updateSuite={updateSuite}
            deleteSuite={deleteSuite}
            createTarget={createTarget}
            createGoldenQa={createGoldenQa}
            updateGoldenQa={updateGoldenQa}
            deleteGoldenQa={deleteGoldenQa}
            uploadSuiteDoc={uploadSuiteDoc}
            deleteSuiteDoc={deleteSuiteDoc}
            uploadDiagnosticProbeFile={uploadDiagnosticProbeFile}
            executeDiagnosticStep={executeDiagnosticStep}
            updateTarget={updateTarget}
            deleteTarget={deleteTarget}
            pingTarget={pingTarget}
            suiteQasQuery={suiteQasQuery}
            suiteDocsQuery={suiteDocsQuery}
            assetSection="测试集"
            onSelectedSuiteIdChange={setSelectedSuite}
          />
        } />
        <Route path="/asset/target" element={
          <AssetCenter
            suites={suitesQuery.data || []}
            targets={targetsQuery.data || []}
            createSuite={createSuite}
            updateSuite={updateSuite}
            deleteSuite={deleteSuite}
            createTarget={createTarget}
            createGoldenQa={createGoldenQa}
            updateGoldenQa={updateGoldenQa}
            deleteGoldenQa={deleteGoldenQa}
            uploadSuiteDoc={uploadSuiteDoc}
            deleteSuiteDoc={deleteSuiteDoc}
            uploadDiagnosticProbeFile={uploadDiagnosticProbeFile}
            executeDiagnosticStep={executeDiagnosticStep}
            updateTarget={updateTarget}
            deleteTarget={deleteTarget}
            pingTarget={pingTarget}
            suiteQasQuery={suiteQasQuery}
            suiteDocsQuery={suiteDocsQuery}
            assetSection="目标环境"
            onSelectedSuiteIdChange={setSelectedSuite}
          />
        } />
      </Routes>
    </MainLayout>
  )
}

export default App
