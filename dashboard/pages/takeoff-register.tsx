import React from 'react';
import { pageStyle, gridStyle, LoadingState, ErrorState, EmptyState, PageHeader } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { BarChart } from '../components/BarChart';
import { PieChart } from '../components/PieChart';
import { useEstimatorProjectsTakeoff } from '../hooks/useEstimatorProjectsTakeoff';

export default function TakeoffRegisterPage() {
  const estimatorProjectsTakeoff = useEstimatorProjectsTakeoff();

  if (estimatorProjectsTakeoff.loading) return <div style={pageStyle}><LoadingState /></div>;
  if (estimatorProjectsTakeoff.error) return <div style={pageStyle}><ErrorState message={estimatorProjectsTakeoff.error} /></div>;
  if (!estimatorProjectsTakeoff.data) return <div style={pageStyle}><EmptyState /></div>;

  return (
    <div style={pageStyle}>
      <PageHeader title="Takeoff Register" description="Quantity register with source, method, confidence, and confirmation state." />
      <DataTable columns={Object.keys(((estimatorProjectsTakeoff.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsTakeoff.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <BarChart data={[]} label="Quantities by Scope" />
      <PieChart data={[]} label="Quantity Source Type" />
    </div>
  );
}
