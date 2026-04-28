import { useApi } from './useApi';

export function useEstimatorProjectsAssumptions() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/assumptions');
}
