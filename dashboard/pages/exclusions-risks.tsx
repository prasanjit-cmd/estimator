import React from 'react';
import { pageStyle, gridStyle, LoadingState, ErrorState, EmptyState, PageHeader } from '../components/ui';
import { MetricCard } from '../components/MetricCard';
import { DataTable } from '../components/DataTable';
import { BarChart } from '../components/BarChart';
import { useEstimatorProjectsReviewSummary } from '../hooks/useEstimatorProjectsReviewSummary';
import { useEstimatorProjectsExclusions } from '../hooks/useEstimatorProjectsExclusions';
import { useEstimatorProjectsRisks } from '../hooks/useEstimatorProjectsRisks';

export default function ExclusionsRisksPage() {
  const estimatorProjectsReviewSummary = useEstimatorProjectsReviewSummary();
  const estimatorProjectsExclusions = useEstimatorProjectsExclusions();
  const estimatorProjectsRisks = useEstimatorProjectsRisks();

  if (estimatorProjectsReviewSummary.loading) return <div style={pageStyle}><LoadingState /></div>;
  if (estimatorProjectsReviewSummary.error) return <div style={pageStyle}><ErrorState message={estimatorProjectsReviewSummary.error} /></div>;
  if (!estimatorProjectsReviewSummary.data) return <div style={pageStyle}><EmptyState /></div>;

  return (
    <div style={pageStyle}>
      <PageHeader title="Exclusions & Risks" description="Client-facing exclusions, internal risk register, severity distribution, and hidden-condition flags." />
      <div style={gridStyle(3)}>
        <MetricCard label="Total" value={Object.values((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.metrics ?? {}).length} />
      </div>
      <DataTable columns={Object.keys(((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <DataTable columns={Object.keys(((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsReviewSummary.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <BarChart data={[]} label="Risk Severity" />
    </div>
  );
}
