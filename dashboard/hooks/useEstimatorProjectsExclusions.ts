import { useApi } from './useApi';

export function useEstimatorProjectsExclusions() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/exclusions');
}
