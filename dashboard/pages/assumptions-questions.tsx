import React from 'react';
import { pageStyle, gridStyle, LoadingState, ErrorState, EmptyState, PageHeader } from '../components/ui';
import { MetricCard } from '../components/MetricCard';
import { DataTable } from '../components/DataTable';
import { useEstimatorProjectsAssumptions } from '../hooks/useEstimatorProjectsAssumptions';

export default function AssumptionsQuestionsPage() {
  const estimatorProjectsAssumptions = useEstimatorProjectsAssumptions();

  if (estimatorProjectsAssumptions.loading) return <div style={pageStyle}><LoadingState /></div>;
  if (estimatorProjectsAssumptions.error) return <div style={pageStyle}><ErrorState message={estimatorProjectsAssumptions.error} /></div>;
  if (!estimatorProjectsAssumptions.data) return <div style={pageStyle}><EmptyState /></div>;

  return (
    <div style={pageStyle}>
      <PageHeader title="Assumptions & Questions" description="Open questions, answered assumptions, owner roles, priority, and downstream impact." />
      <div style={gridStyle(3)}>
        <MetricCard label="Total" value={Object.values((estimatorProjectsAssumptions.data as Record<string,unknown>)?.metrics ?? {}).length} />
      </div>
      <DataTable columns={Object.keys(((estimatorProjectsAssumptions.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsAssumptions.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <DataTable columns={Object.keys(((estimatorProjectsAssumptions.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsAssumptions.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
    </div>
  );
}
