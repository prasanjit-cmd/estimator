import React from 'react';
import { pageStyle, gridStyle, LoadingState, ErrorState, EmptyState, PageHeader } from '../components/ui';
import { MetricCard } from '../components/MetricCard';
import { DataTable } from '../components/DataTable';
import { ActivityFeed } from '../components/ActivityFeed';
import { useEstimatorProjectsReviewSummary } from '../hooks/useEstimatorProjectsReviewSummary';
import { useEstimatorProjects } from '../hooks/useEstimatorProjects';
import { useEstimatorProjectsOutputs } from '../hooks/useEstimatorProjectsOutputs';

export default function LeadReviewOutputsPage() {
  const estimatorProjectsReviewSummary = useEstimatorProjectsReviewSummary();
  const estimatorProjects = useEstimatorProjects();
  const estimatorProjectsOutputs = useEstimatorProjectsOutputs();

  if (estimatorProjectsReviewSummary.loading) return <div style={pageStyle}><LoadingState /></div>;
  if (estimatorProjectsReviewSummary.error) return <div style={pageStyle}><ErrorState message={estimatorProjectsReviewSummary.error} /></div>;
  if (!estimatorProjectsReviewSummary.data) return <div style={pageStyle}><EmptyState /></div>;

  return (
    <div style={pageStyle}>
      <PageHeader title="Lead Review & Outputs" description="Approval checklist, internal review summary, approval history, and package artifacts." />
      <div style={gridStyle(3)}>
        <MetricCard label="Total" value={Object.values((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.metrics ?? {}).length} />
      </div>
      <DataTable columns={Object.keys(((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <ActivityFeed items={[]} />
      <DataTable columns={Object.keys(((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
    </div>
  );
}
