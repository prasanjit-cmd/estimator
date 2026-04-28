import { useApi } from './useApi';

export function useEstimatorProjectsOutputs() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/outputs');
}
