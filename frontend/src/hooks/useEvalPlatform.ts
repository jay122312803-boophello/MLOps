import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import type { EvalRun, GoldenQA, RunLiveMetrics, RunProcess, TargetConfig, TestSuite, TraceSnapshot } from '../types/eval'

const api = axios.create({ baseURL: '/api' })

export function useEvalPlatform() {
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
    refetchInterval: 2000
  })

  const createSuite = useMutation({
    mutationFn: async (payload: { name: string; description?: string }) =>
      (await api.post<TestSuite>('/suites/', payload)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suites'] })
  })

  const createTarget = useMutation({
    mutationFn: async (payload: { name: string; api_url: string; auth_token?: string; schema_mapping: Record<string, unknown> }) =>
      (await api.post<TargetConfig>('/targets/', payload)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['targets'] })
  })

  const createGoldenQa = useMutation({
    mutationFn: async (payload: { suite_id: string; query: string; expected_answer: string }) =>
      (await api.post<GoldenQA>('/golden_qa/', payload)).data,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['qas', variables.suite_id] })
    }
  })

  const runEval = useMutation({
    mutationFn: async (payload: { suite_id: string; target_id: string; target_system_version?: string }) =>
      (await api.post<{ run_id: string; task_id: string }>('/evals/run', payload)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['runs'] })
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

  return {
    suitesQuery,
    targetsQuery,
    runsQuery,
    createSuite,
    createTarget,
    createGoldenQa,
    runEval,
    useSuiteQas,
    useRunSnapshots,
    useRunProcess,
    useRunLiveMetrics
  }
}
