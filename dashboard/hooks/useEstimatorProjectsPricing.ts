import { useApi } from './useApi';

export function useEstimatorProjectsPricing() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/pricing');
}
