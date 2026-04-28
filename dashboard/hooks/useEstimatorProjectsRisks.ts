import { useApi } from './useApi';

export function useEstimatorProjectsRisks() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/risks');
}
