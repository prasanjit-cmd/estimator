import React from 'react';
import { pageStyle, gridStyle, LoadingState, ErrorState, EmptyState, PageHeader } from '../components/ui';
import { MetricCard } from '../components/MetricCard';
import { DataTable } from '../components/DataTable';
import { useEstimatorProjectsDocuments } from '../hooks/useEstimatorProjectsDocuments';
import { useEstimatorProjectsFacts } from '../hooks/useEstimatorProjectsFacts';

export default function DocumentsExtractionPage() {
  const estimatorProjectsDocuments = useEstimatorProjectsDocuments();
  const estimatorProjectsFacts = useEstimatorProjectsFacts();

  if (estimatorProjectsDocuments.loading) return <div style={pageStyle}><LoadingState /></div>;
  if (estimatorProjectsDocuments.error) return <div style={pageStyle}><ErrorState message={estimatorProjectsDocuments.error} /></div>;
  if (!estimatorProjectsDocuments.data) return <div style={pageStyle}><EmptyState /></div>;

  return (
    <div style={pageStyle}>
      <PageHeader title="Documents & Extraction" description="Uploaded files, extraction state, extracted facts, confidence, and source traceability." />
      <div style={gridStyle(3)}>
        <MetricCard label="Total" value={Object.values((estimatorProjectsDocuments.data as Record<string,unknown>)?.metrics ?? {}).length} />
      </div>
      <DataTable columns={Object.keys(((estimatorProjectsDocuments.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsDocuments.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
      <DataTable columns={Object.keys(((estimatorProjectsDocuments.data as Record<string,unknown>)?.items as Record<string,unknown>[])?.[0] ?? {})} rows={((estimatorProjectsDocuments.data as Record<string,unknown>)?.items as Record<string,unknown>[]) ?? []} />
    </div>
  );
}
