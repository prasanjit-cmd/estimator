import { useApi } from './useApi';

export function useEstimatorProjects() {
  return useApi<Record<string, unknown>>('/api/estimator/projects');
}
