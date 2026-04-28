import { useApi } from './useApi';

export function useEstimatorProjectsReviewSummary() {
  return useApi<Record<string, unknown>>('/api/estimator/projects/:projectId/review-summary');
}
