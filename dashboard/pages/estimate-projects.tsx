import React from 'react';
import { pageStyle, gridStyle, LoadingState, ErrorState, EmptyState, PageHeader } from '../components/ui';
import { MetricCard } from '../components/MetricCard';
import { DataTable } from '../components/DataTable';
import { ActivityFeed } from '../components/ActivityFeed';
import { useEstimatorProjects } from '../hooks/useEstimatorProjects';

export default function EstimateProjectsPage() {
  const estimatorProjects = useEstimatorProjects();

  if (estimatorProjects.loading) return <div style={pageStyle}><LoadingState /></div>;
  if (estimatorProjects.error) return <div style={pageStyle}><ErrorState message={estimatorProjects.error} /></div>;
  if (!estimatorProjects.data) return <div style={pageStyle}><EmptyState /></div>;

  return (
    <div style={pageStyle}>
      <PageHeader title="Estimate Projects" description="Portfolio overview for drafts, review queue, approved packages, and blockers." />
      <div style={gridStyle(3)}>
        <MetricCard label="Total" value={Object.values((estimatorProjects.data as Record<string,unknown>)?.metrics ?? {}).length} />
      </div>
      <DataTable columns={Object.keys(((estimatorProjects.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjects.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <ActivityFeed items={[]} />
    </div>
  );
}
