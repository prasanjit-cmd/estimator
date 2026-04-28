import { useApi } from './useApi';

export function useEstimatorProjectsFacts() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/facts');
}
