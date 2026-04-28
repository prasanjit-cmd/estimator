import { useApi } from './useApi';

export function useEstimatorProjectsDocuments() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/documents');
}
