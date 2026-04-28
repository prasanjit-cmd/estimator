export type ProjectStatus = 'draft' | 'awaiting_review' | 'approved' | 'archived';
export type DocumentFileType = 'pdf' | 'image' | 'drawing' | 'spreadsheet' | 'text' | 'other';
export type ExtractionStatus = 'pending' | 'complete' | 'failed';
export type ReviewStatus = 'unreviewed' | 'accepted' | 'rejected';
export type ScopeReviewStatus = 'draft' | 'reviewed' | 'approved';
export type ValidationStatus = 'valid' | 'failed';
export type AssumptionStatus = 'open' | 'answered' | 'waived';
export type Priority = 'low' | 'medium' | 'high' | 'critical';
export type ImpactType = 'pricing' | 'exclusion' | 'quantity' | 'confidence' | 'schedule' | 'other';
export type OwnerRole = 'sales' | 'pm' | 'lead_estimator' | 'client' | 'other';
export type ScopeCategory =
  | 'siding'
  | 'windows'
  | 'roofing'
  | 'decks_balconies'
  | 'waterproofing'
  | 'painting'
  | 'general_conditions'
  | 'doors'
  | 'trim'
  | 'other';
export type InclusionStatus = 'included' | 'alternate' | 'allowance' | 'excluded';
export type MeasurementMethod = 'extracted' | 'inferred' | 'user_provided' | 'measured' | 'placeholder';
export type PricingStatus = 'draft' | 'blocked' | 'reviewed' | 'approved';
export type SourceType = 'fact' | 'assumption' | 'risk' | 'manual';
export type RiskSeverity = 'low' | 'medium' | 'high' | 'critical';
export type RiskProbability = 'low' | 'medium' | 'high';
export type RiskStatus = 'open' | 'acknowledged' | 'resolved';
export type ArtifactType = 'pdf' | 'markdown' | 'spreadsheet' | 'internal_review' | 'other';
export type ArtifactStatus = 'generated' | 'failed' | 'draft';

export interface EstimateProject {
  id: string;
  project_name: string;
  client_name: string | null;
  property_name: string | null;
  location: string | null;
  building_count: number | null;
  unit_count: number | null;
  story_count: number | null;
  renovation_type: string;
  status: ProjectStatus;
  created_by: string | null;
  lead_estimator: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface InputDocument {
  id: string;
  project_id: string;
  file_name: string;
  file_type: DocumentFileType;
  local_path: string;
  file_hash: string;
  page_count: number | null;
  sheet_count: number | null;
  uploaded_by: string | null;
  uploaded_at: Date;
  extraction_status: ExtractionStatus;
  extraction_confidence: number | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ExtractedFact {
  id: string;
  project_id: string;
  document_id: string | null;
  fact_type: string;
  fact_key: string;
  fact_value: string;
  source_page: string | null;
  source_snippet: string | null;
  extraction_method: 'pdf' | 'ocr' | 'spreadsheet' | 'user' | 'manual';
  confidence: number;
  review_status: ReviewStatus;
  created_at: Date;
  updated_at: Date;
}

export interface CostLibraryVersion {
  id: string;
  library_name: string;
  source_file_name: string;
  source_file_hash: string;
  effective_date: string | null;
  imported_by: string | null;
  imported_at: Date;
  validation_status: ValidationStatus;
  validation_errors_json: unknown | null;
  created_at: Date;
  updated_at: Date;
}

export interface CostItem {
  id: string;
  library_version_id: string;
  item_code: string;
  description: string;
  scope_category: string;
  unit: string;
  material_unit_cost: number | null;
  labor_unit_cost: number | null;
  equipment_unit_cost: number | null;
  production_rate: number | null;
  waste_factor: number | null;
  default_markup_pct: number | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Assumption {
  id: string;
  project_id: string;
  question: string;
  category: string;
  impact: ImpactType;
  owner_role: OwnerRole | null;
  answer: string | null;
  answered_by: string | null;
  answered_at: Date | null;
  status: AssumptionStatus;
  priority: Priority;
  source_fact_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ScopeItem {
  id: string;
  project_id: string;
  scope_category: ScopeCategory;
  description: string;
  inclusion_status: InclusionStatus;
  source_fact_id: string | null;
  confidence: number;
  review_status: ScopeReviewStatus;
  created_at: Date;
  updated_at: Date;
}

export interface TakeoffQuantity {
  id: string;
  project_id: string;
  scope_item_id: string;
  quantity: number;
  unit: string;
  measurement_method: MeasurementMethod;
  source_document_id: string | null;
  source_page: string | null;
  source_snippet: string | null;
  confidence: number;
  confirmed: boolean;
  confirmed_by: string | null;
  confirmed_at: Date | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface EstimateLineItem {
  id: string;
  project_id: string;
  scope_item_id: string | null;
  takeoff_quantity_id: string | null;
  cost_item_id: string | null;
  description: string;
  quantity: number;
  unit: string;
  material_cost: number | null;
  labor_cost: number | null;
  equipment_cost: number | null;
  waste_cost: number | null;
  subtotal: number;
  markup_pct: number | null;
  contingency_pct: number | null;
  total: number;
  low_range_total: number | null;
  high_range_total: number | null;
  pricing_status: PricingStatus;
  override_reason: string | null;
  confidence: number;
  created_at: Date;
  updated_at: Date;
}

export interface Exclusion {
  id: string;
  project_id: string;
  scope_category: string;
  statement: string;
  client_facing: boolean;
  source_type: SourceType | null;
  source_id: string | null;
  review_status: ScopeReviewStatus;
  created_at: Date;
  updated_at: Date;
}

export interface RiskItem {
  id: string;
  project_id: string;
  risk_category: string;
  description: string;
  severity: RiskSeverity;
  probability: RiskProbability;
  pricing_impact: string | null;
  confidence_impact: number | null;
  mitigation: string | null;
  owner_role: string | null;
  status: RiskStatus;
  created_at: Date;
  updated_at: Date;
}

export interface ApprovalRecord {
  id: string;
  project_id: string;
  approver: string;
  approver_role: 'lead_estimator';
  approved_total: number;
  low_range_total: number | null;
  high_range_total: number | null;
  approval_notes: string | null;
  approved_at: Date;
  package_version: number;
  created_at: Date;
  updated_at: Date;
}

export interface OutputArtifact {
  id: string;
  project_id: string;
  approval_record_id: string | null;
  artifact_type: ArtifactType;
  local_path: string;
  package_version: number;
  generated_by: string | null;
  generated_at: Date;
  status: ArtifactStatus;
  created_at: Date;
  updated_at: Date;
}

export interface ActivityEvent {
  id: string;
  project_id: string | null;
  event_type: string;
  actor: string | null;
  summary: string;
  payload_json: unknown | null;
  created_at: Date;
  updated_at: Date;
}
