import { useApi } from './useApi';

export function useEstimatorProjectsTakeoff() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/takeoff');
}
