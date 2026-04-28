import { useApi } from './useApi';

export function useEstimatorProjectsScopeItems() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/scope-items');
}
