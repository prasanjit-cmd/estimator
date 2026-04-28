import React from 'react';
import { pageStyle, gridStyle, LoadingState, ErrorState, EmptyState, PageHeader } from '../components/ui';
import { MetricCard } from '../components/MetricCard';
import { DataTable } from '../components/DataTable';
import { ActivityFeed } from '../components/ActivityFeed';
import { BarChart } from '../components/BarChart';
import { useEstimatorProjectsPricing } from '../hooks/useEstimatorProjectsPricing';

export default function PricingPage() {
  const estimatorProjectsPricing = useEstimatorProjectsPricing();

  if (estimatorProjectsPricing.loading) return <div style={pageStyle}><LoadingState /></div>;
  if (estimatorProjectsPricing.error) return <div style={pageStyle}><ErrorState message={estimatorProjectsPricing.error} /></div>;
  if (!estimatorProjectsPricing.data) return <div style={pageStyle}><EmptyState /></div>;

  return (
    <div style={pageStyle}>
      <PageHeader title="Pricing" description="Line item pricing, totals, ranges, missing costs, stale costs, and overrides." />
      <div style={gridStyle(3)}>
        <MetricCard label="Total" value={Object.values((estimatorProjectsPricing.data as Record<string,unknown>)?.metrics ?? {}).length} />
      </div>
      <DataTable columns={Object.keys(((estimatorProjectsPricing.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsPricing.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <BarChart data={[]} label="Total by Scope" />
      <ActivityFeed items={[]} />
    </div>
  );
}
