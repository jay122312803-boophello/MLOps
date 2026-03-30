import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import type { EvalRun, GoldenQA, RunLiveMetrics, RunProcess, TargetConfig, TestSuite, TraceSnapshot } from '../types/eval'

const api = axios.create({ baseURL: '/api' })

export function useEvalPlatform(schedulePollingEnabled = false) {
  const queryClient = useQueryClient()

  const suitesQuery = useQuery({
    queryKey: ['suites'],
    queryFn: async () => (await api.get<TestSuite[]>('/suites/')).data
  })

  const targetsQuery = useQuery({
    queryKey: ['targets'],
    queryFn: async () => (await api.get<TargetConfig[]>('/targets/')).data
  })

  const runsQuery = useQuery({
    queryKey: ['runs'],
    queryFn: async () => (await api.get<EvalRun[]>('/evals/runs')).data,
    refetchInterval: schedulePollingEnabled ? 10000 : false
  })

  const createSuite = useMutation({
    mutationFn: async (payload: { name: string; description?: string }) =>
      (await api.post<TestSuite>('/suites/', payload)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suites'] })
  })

  const updateSuite = useMutation({
    mutationFn: async (payload: { suite_id: string; name: string; description?: string }) =>
      (await api.put<TestSuite>(`/suites/${payload.suite_id}`, {
        name: payload.name,
        description: payload.description
      })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suites'] })
  })

  const deleteSuite = useMutation({
    mutationFn: async (payload: { suite_id: string }) => (await api.delete<{ ok: boolean }>(`/suites/${payload.suite_id}`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suites'] })
      queryClient.invalidateQueries({ queryKey: ['runs'] })
      queryClient.invalidateQueries({ queryKey: ['parse-runs'] })
    }
  })

  const createTarget = useMutation({
    mutationFn: async (payload: { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }) =>
      (await api.post<TargetConfig>('/targets/', payload)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['targets'] })
  })

  const createGoldenQa = useMutation({
    mutationFn: async (payload: { suite_id: string; query: string; expected_answer: string; reference_context?: string }) =>
      (await api.post<GoldenQA>('/golden_qa/', payload)).data,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['qas', variables.suite_id] })
    }
  })

  const updateGoldenQa = useMutation({
    mutationFn: async (payload: { qa_id: string; suite_id: string; query: string; expected_answer: string; reference_context?: string }) =>
      (await api.put<GoldenQA>(`/golden_qa/${payload.qa_id}`, {
        query: payload.query,
        expected_answer: payload.expected_answer,
        reference_context: payload.reference_context
      })).data,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['qas', variables.suite_id] })
    }
  })

  const deleteGoldenQa = useMutation({
    mutationFn: async (payload: { qa_id: string; suite_id: string }) =>
      (await api.delete<{ ok: boolean }>(`/golden_qa/${payload.qa_id}`)).data,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['qas', variables.suite_id] })
    }
  })

  const runEval = useMutation({
    mutationFn: async (payload: { suite_id: string; target_id: string; target_system_version?: string }) =>
      (await api.post<{ run_id: string; task_id: string }>('/evals/run', payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['runs'] })
      queryClient.invalidateQueries({ queryKey: ['sandboxes'] })
    }
  })

  const deleteRun = useMutation({
    mutationFn: async (payload: { run_id: string }) => (await api.delete<{ ok: boolean }>(`/evals/runs/${payload.run_id}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['runs'] })
  })

  const retryRun = useMutation({
    mutationFn: async (payload: { run_id: string }) => (await api.post<{ ok: boolean; task_id: string; run_id: string }>(`/evals/runs/${payload.run_id}/retry`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['runs'] })
  })

  const updateTarget = useMutation({
    mutationFn: async (payload: { target_id: string; name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }) =>
      (await api.put<TargetConfig>(`/targets/${payload.target_id}`, {
        name: payload.name,
        api_url: payload.api_url,
        auth_token: payload.auth_token,
        schema_mapping: payload.schema_mapping
      })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['targets'] })
  })

  const deleteTarget = useMutation({
    mutationFn: async (payload: { target_id: string }) => (await api.delete<{ ok: boolean }>(`/targets/${payload.target_id}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['targets'] })
  })

  const pingTarget = useMutation({
    mutationFn: async (payload: { target_id: string }) => (await api.post<{ ok: boolean; status_code: number }>(`/targets/${payload.target_id}/ping`)).data
  })

  const useSuiteQas = (suiteId: string) =>
    useQuery({
      queryKey: ['qas', suiteId],
      queryFn: async () => (await api.get<GoldenQA[]>(`/suites/${suiteId}/golden_qa`)).data,
      enabled: !!suiteId
    })

  const useRunSnapshots = (runId: string) =>
    useQuery({
      queryKey: ['snapshots', runId],
      queryFn: async () => (await api.get<TraceSnapshot[]>(`/evals/runs/${runId}/snapshots`)).data,
      enabled: !!runId,
      refetchInterval: 2000
    })

  const useRunProcess = (runId: string, enabled = true) =>
    useQuery({
      queryKey: ['run-process', runId],
      queryFn: async () => (await api.get<RunProcess>(`/evals/runs/${runId}/process`)).data,
      enabled: !!runId && enabled,
      refetchInterval: 1000
    })

  const useRunLiveMetrics = (runId: string, enabled = true) =>
    useQuery({
      queryKey: ['run-live-metrics', runId],
      queryFn: async () => (await api.get<RunLiveMetrics>(`/evals/runs/${runId}/live-metrics`)).data,
      enabled: !!runId && enabled,
      refetchInterval: 1000
    })

  const useSuiteDocs = (suiteId: string) =>
    useQuery({
      queryKey: ['docs', suiteId],
      queryFn: async () => (await api.get<any[]>(`/suites/${suiteId}/docs`)).data,
      enabled: !!suiteId
    })

  const useParseRunChunks = (runId: string, knId: string | null, page: number = 1, size: number = 50) =>
    useQuery({
      queryKey: ['parse-chunks', runId, knId, page, size],
      queryFn: async () => (await api.get<{ total: number; current_page: number; size: number; chunks: any[] }>(`/parse-runs/${runId}/chunks?kn_id=${knId}&page=${page}&size=${size}`)).data,
      enabled: !!runId && !!knId
    })

  const uploadSuiteDoc = useMutation({
    mutationFn: async (payload: { suite_id: string; file: File; overwrite?: boolean }) => {
      const formData = new FormData()
      formData.append('file', payload.file)
      return (await api.post<any>(`/suites/${payload.suite_id}/docs?overwrite=${payload.overwrite ? 'true' : 'false'}`, formData)).data
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['docs', variables.suite_id] })
    }
  })

  const deleteSuiteDoc = useMutation({
    mutationFn: async (payload: { suite_id: string; doc_id: string }) =>
      (await api.delete<{ ok: boolean }>(`/suites/${payload.suite_id}/docs/${payload.doc_id}`)).data,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['docs', variables.suite_id] })
    }
  })

  const uploadDiagnosticProbeFile = useMutation({
    mutationFn: async (payload: { file: File }) => {
      const formData = new FormData()
      formData.append('file', payload.file)
      return (await api.post<{ token: string; filename: string; size: number }>('/diagnostics/probe-file', formData)).data
    }
  })

  const executeDiagnosticStep = useMutation({
    mutationFn: async (payload: { target_id: string; step_key: string; context: Record<string, unknown>; overrides: Record<string, unknown> }) =>
      (
        await api.post<{
          ok: boolean
          step_key: string
          context: Record<string, unknown>
          trace?: { request: Record<string, unknown>; response: Record<string, unknown>; elapsed_ms?: number | null }
          error_message?: string
          result?: Record<string, unknown>
        }>('/diagnostics/execute-step', payload)
      ).data
  })

  const sandboxesQuery = useQuery({
    queryKey: ['sandboxes'],
    queryFn: async () => (await api.get<any[]>('/sandboxes')).data
  })

  const syncSandbox = useMutation({
    mutationFn: async (payload: { sandbox_id: string }) => (await api.post<{ ok: boolean; status: string }>(`/sandboxes/${payload.sandbox_id}/sync`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sandboxes'] })
  })

  const deleteSandbox = useMutation({
    mutationFn: async (payload: { sandbox_id: string }) => (await api.delete<{ ok: boolean }>(`/sandboxes/${payload.sandbox_id}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sandboxes'] })
  })

  const parseRunsQuery = useQuery({
    queryKey: ['parse-runs'],
    queryFn: async () => (await api.get<any[]>('/parse-runs')).data,
    refetchInterval: schedulePollingEnabled ? 10000 : false
  })

  const createParseRun = useMutation({
    mutationFn: async (payload: { suite_id: string; target_id: string; background?: boolean }) =>
      (await api.post<any>(`/parse-runs?background=${payload.background ? 'true' : 'false'}`, {
        suite_id: payload.suite_id,
        target_id: payload.target_id
      })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['parse-runs'] })
  })

  const deleteParseRun = useMutation({
    mutationFn: async (payload: { run_id: string }) => (await api.delete<{ ok: boolean }>(`/parse-runs/${payload.run_id}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['parse-runs'] })
  })

  const retryParseRun = useMutation({
    mutationFn: async (payload: { run_id: string }) => (await api.post<{ ok: boolean; task_id: string; run_id: string }>(`/parse-runs/${payload.run_id}/retry`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['parse-runs'] })
  })

  return {
    suitesQuery,
    targetsQuery,
    runsQuery,
    sandboxesQuery,
    parseRunsQuery,
    createSuite,
    updateSuite,
    deleteSuite,
    createTarget,
    createGoldenQa,
    updateGoldenQa,
    deleteGoldenQa,
    runEval,
    deleteRun,
    retryRun,
    updateTarget,
    deleteTarget,
    pingTarget,
    syncSandbox,
    deleteSandbox,
    createParseRun,
    deleteParseRun,
    retryParseRun,
    useSuiteQas,
    useSuiteDocs,
    useParseRunChunks,
    uploadSuiteDoc,
    deleteSuiteDoc,
    uploadDiagnosticProbeFile,
    executeDiagnosticStep,
    useRunSnapshots,
    useRunProcess,
    useRunLiveMetrics
  }
}
