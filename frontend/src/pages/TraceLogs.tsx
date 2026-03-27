import { useMemo, useState } from 'react'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import type { UseQueryResult } from '@tanstack/react-query'
import type { EvalRun, GoldenQA, TraceSnapshot } from '../types/eval'
import { UiSelect } from '../components/UiSelect'

type TraceLogsProps = {
  runs: EvalRun[]
  selectedRunId: string
  onSelectedRunIdChange: (value: string) => void
  snapshotsQuery: UseQueryResult<TraceSnapshot[], Error>
  suiteQasQuery: UseQueryResult<GoldenQA[], Error>
}

function similarityFlag(snapshot: TraceSnapshot, qa?: GoldenQA) {
  if (!qa) return false
  if (!snapshot.actual_answer || !qa.expected_answer) return true
  const expected = qa.expected_answer.trim()
  const actual = snapshot.actual_answer.trim()
  if (!expected || !actual) return true
  return !actual.includes(expected.slice(0, Math.min(12, expected.length)))
}

export function TraceLogs({ runs, selectedRunId, onSelectedRunIdChange, snapshotsQuery, suiteQasQuery }: TraceLogsProps) {
  const [selectedSnapshotId, setSelectedSnapshotId] = useState('')
  const snapshots = snapshotsQuery.data || []
  const qaMap = useMemo(() => {
    const map = new Map<string, GoldenQA>()
    for (const qa of suiteQasQuery.data || []) map.set(qa.id, qa)
    return map
  }, [suiteQasQuery.data])

  const selectedSnapshot = useMemo(() => {
    if (!snapshots.length) return undefined
    if (!selectedSnapshotId) return snapshots[0]
    return snapshots.find((item) => item.id === selectedSnapshotId) || snapshots[0]
  }, [snapshots, selectedSnapshotId])

  const selectedQa = selectedSnapshot ? qaMap.get(selectedSnapshot.qa_id) : undefined

  return (
    <div className="panel-canvas">
      <div className="panel-frame">
        <div className="page-head">
          <div className="page-head-left">
            <div className="page-title-row">
              <h1 className="page-title">快照日志</h1>
            </div>
            <div style={{ color: 'var(--text-sub)', fontSize: 14 }}>按 Run 查看 Query 级别案发现场，支持标准答案与召回内容对照</div>
          </div>
        </div>

        <div className="action-bar" style={{ marginTop: 0 }}>
          <div className="action-left">
            <UiSelect
              value={selectedRunId}
              onChange={onSelectedRunIdChange}
              placeholder="选择 Run"
              className="trace-run-select"
              options={runs.map((run) => ({ value: run.id, label: `${run.run_id} | ${run.status}` }))}
            />
          </div>
        </div>

        <div className="panel-body">
          {selectedRunId ? (
            <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 16, minHeight: 520 }}>
              <div className="card" style={{ padding: 12, overflow: 'auto' }}>
                <div style={{ fontWeight: 700, marginBottom: 10 }}>Query 列表</div>
                {snapshots.length ? (
                  snapshots.map((snapshot) => {
                    const qa = qaMap.get(snapshot.qa_id)
                    const risky = similarityFlag(snapshot, qa)
                    const active = (selectedSnapshot?.id || snapshots[0]?.id) === snapshot.id
                    return (
                      <button
                        key={snapshot.id}
                        onClick={() => setSelectedSnapshotId(snapshot.id)}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                          background: active ? 'var(--primary-light)' : 'white',
                          borderRadius: 10,
                          padding: 10,
                          marginBottom: 8,
                          cursor: 'pointer'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`status-dot ${risky ? 'offline' : 'online'}`} />
                          <span style={{ fontWeight: 600, fontSize: 13 }}>{snapshot.query}</span>
                        </div>
                        <div style={{ marginTop: 6, color: 'var(--text-sub)', fontSize: 12 }}>
                          {risky ? '疑似偏差样本' : '回答基本匹配'}
                        </div>
                      </button>
                    )
                  })
                ) : (
                  <div className="empty-state">当前 Run 暂无快照</div>
                )}
              </div>

              <div className="card" style={{ padding: 16 }}>
                {selectedSnapshot ? (
                  <>
                    <div style={{ fontWeight: 700, marginBottom: 10 }}>详细诊断</div>
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontWeight: 600, marginBottom: 8 }}>区域 1：输入与预期</div>
                      <div className="code-pre" style={{ minHeight: 140 }}>
                        Query:
                        {'\n'}
                        {selectedSnapshot.query || '-'}
                        {'\n\n'}
                        Expected Answer:
                        {'\n'}
                        {selectedQa?.expected_answer || '-'}
                      </div>
                    </div>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>区域 2：检索快照（Context Snippets）</div>
                    <div className="code-pre" style={{ marginBottom: 12 }}>
                      {(selectedSnapshot.retrieved_chunks || []).join('\n\n')}
                    </div>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>区域 3：实际生成（Actual Output）</div>
                    <div className="code-pre" style={{ marginBottom: 12, minHeight: 140 }}>
                      {selectedSnapshot.actual_answer || '-'}
                    </div>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>原始响应 JSON</div>
                    <SyntaxHighlighter language="json" style={oneDark} customStyle={{ margin: 0, borderRadius: 12, maxHeight: 260 }}>
                      {JSON.stringify(selectedSnapshot.raw_target_response || {}, null, 2)}
                    </SyntaxHighlighter>
                  </>
                ) : (
                  <div className="empty-state">请选择左侧 Query 查看详情</div>
                )}
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-icon"><i className="fa-regular fa-folder-open" /></div>
              请选择一个 Run 进入快照诊断
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
