export type TestSuite = {
  id: string
  name: string
  description?: string
  created_at?: string
  qa_count?: number
  doc_count?: number
}

export type GoldenQA = {
  id: string
  suite_id: string
  query: string
  expected_answer: string
  reference_context?: string
}

export type TargetConfig = {
  id: string
  name: string
  api_url: string
  auth_token?: string
  schema_mapping: Record<string, unknown>
}

export type EvalRun = {
  id: string
  run_id: string
  suite_id: string
  target_id: string
  status: string
  error_message?: string | null
  target_system_version?: string | null
  created_at?: string
  started_at?: string | null
  ended_at?: string | null
}

export type TraceSnapshot = {
  id: string
  run_id: string
  qa_id: string
  query: string
  retrieved_chunks: string[]
  actual_answer: string
  raw_target_response: Record<string, unknown>
  created_at?: string
}

export type RunProcessStep = {
  key: string
  title: string
  status: 'waiting' | 'running' | 'done' | 'failed'
  logs: string[]
  duration_seconds: number
}

export type RunProcess = {
  run_id: string
  status: string
  target_system_version?: string | null
  steps: RunProcessStep[]
  non_db_materials: Record<string, never>
  error_message?: string | null
}

export type RunLiveMetrics = {
  run_id: string
  status: string
  total_queries: number
  evaluated_queries: number
  distribution: {
    success: number
    hallucination: number
    missed: number
  }
  score_progress: number
}
