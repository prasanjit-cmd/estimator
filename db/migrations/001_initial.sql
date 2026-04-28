-- Initial PostgreSQL schema for the exterior renovation estimator.
-- IDs are application-generated text IDs so they can match local-first/offline workflows.

BEGIN;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS estimate_projects (
  id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  client_name TEXT,
  property_name TEXT,
  location TEXT,
  building_count INTEGER CHECK (building_count IS NULL OR building_count >= 0),
  unit_count INTEGER CHECK (unit_count IS NULL OR unit_count >= 0),
  story_count INTEGER CHECK (story_count IS NULL OR story_count >= 0),
  renovation_type TEXT NOT NULL DEFAULT 'multifamily_exterior',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'awaiting_review', 'approved', 'archived')),
  created_by TEXT,
  lead_estimator TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_estimate_projects_status ON estimate_projects(status);
CREATE INDEX IF NOT EXISTS idx_estimate_projects_updated_at ON estimate_projects(updated_at DESC);

CREATE TABLE IF NOT EXISTS input_documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'image', 'drawing', 'spreadsheet', 'text', 'other')),
  local_path TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  page_count INTEGER CHECK (page_count IS NULL OR page_count >= 0),
  sheet_count INTEGER CHECK (sheet_count IS NULL OR sheet_count >= 0),
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  extraction_status TEXT NOT NULL DEFAULT 'pending' CHECK (extraction_status IN ('pending', 'complete', 'failed')),
  extraction_confidence NUMERIC(5,4) CHECK (extraction_confidence IS NULL OR (extraction_confidence >= 0 AND extraction_confidence <= 1)),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_input_document_hash_per_project UNIQUE (project_id, file_hash)
);

CREATE INDEX IF NOT EXISTS idx_input_documents_project ON input_documents(project_id);
CREATE INDEX IF NOT EXISTS idx_input_documents_hash ON input_documents(project_id, file_hash);
CREATE INDEX IF NOT EXISTS idx_input_documents_extraction_status ON input_documents(project_id, extraction_status);

CREATE TABLE IF NOT EXISTS extracted_facts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  document_id TEXT REFERENCES input_documents(id) ON DELETE SET NULL,
  fact_type TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  fact_value TEXT NOT NULL,
  source_page TEXT,
  source_snippet TEXT,
  extraction_method TEXT NOT NULL CHECK (extraction_method IN ('pdf', 'ocr', 'spreadsheet', 'user', 'manual')),
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  review_status TEXT NOT NULL DEFAULT 'unreviewed' CHECK (review_status IN ('unreviewed', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_extracted_facts_project ON extracted_facts(project_id);
CREATE INDEX IF NOT EXISTS idx_extracted_facts_document ON extracted_facts(document_id);
CREATE INDEX IF NOT EXISTS idx_extracted_facts_type ON extracted_facts(fact_type, fact_key);
CREATE INDEX IF NOT EXISTS idx_extracted_facts_review_status ON extracted_facts(project_id, review_status);

CREATE TABLE IF NOT EXISTS cost_library_versions (
  id TEXT PRIMARY KEY,
  library_name TEXT NOT NULL,
  source_file_name TEXT NOT NULL,
  source_file_hash TEXT NOT NULL,
  effective_date DATE,
  imported_by TEXT,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  validation_status TEXT NOT NULL CHECK (validation_status IN ('valid', 'failed')),
  validation_errors_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_cost_library_source_hash UNIQUE (library_name, source_file_hash)
);

CREATE INDEX IF NOT EXISTS idx_cost_library_versions_effective_date ON cost_library_versions(effective_date DESC);
CREATE INDEX IF NOT EXISTS idx_cost_library_versions_validation_status ON cost_library_versions(validation_status);

CREATE TABLE IF NOT EXISTS cost_items (
  id TEXT PRIMARY KEY,
  library_version_id TEXT NOT NULL REFERENCES cost_library_versions(id) ON DELETE CASCADE,
  item_code TEXT NOT NULL,
  description TEXT NOT NULL,
  scope_category TEXT NOT NULL,
  unit TEXT NOT NULL,
  material_unit_cost NUMERIC(12,2) CHECK (material_unit_cost IS NULL OR material_unit_cost >= 0),
  labor_unit_cost NUMERIC(12,2) CHECK (labor_unit_cost IS NULL OR labor_unit_cost >= 0),
  equipment_unit_cost NUMERIC(12,2) CHECK (equipment_unit_cost IS NULL OR equipment_unit_cost >= 0),
  production_rate NUMERIC(12,4) CHECK (production_rate IS NULL OR production_rate >= 0),
  waste_factor NUMERIC(7,4) CHECK (waste_factor IS NULL OR waste_factor >= 0),
  default_markup_pct NUMERIC(7,4) CHECK (default_markup_pct IS NULL OR default_markup_pct >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_cost_item_code UNIQUE (library_version_id, item_code)
);

CREATE INDEX IF NOT EXISTS idx_cost_items_library ON cost_items(library_version_id);
CREATE INDEX IF NOT EXISTS idx_cost_items_scope ON cost_items(scope_category);
CREATE INDEX IF NOT EXISTS idx_cost_items_description_trgm_fallback ON cost_items USING btree (description);

CREATE TABLE IF NOT EXISTS assumptions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  category TEXT NOT NULL,
  impact TEXT NOT NULL CHECK (impact IN ('pricing', 'exclusion', 'quantity', 'confidence', 'schedule', 'other')),
  owner_role TEXT CHECK (owner_role IS NULL OR owner_role IN ('sales', 'pm', 'lead_estimator', 'client', 'other')),
  answer TEXT,
  answered_by TEXT,
  answered_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'waived')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  source_fact_id TEXT REFERENCES extracted_facts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT assumption_answer_consistency CHECK (
    (status = 'answered' AND answer IS NOT NULL AND answered_at IS NOT NULL)
    OR status <> 'answered'
  )
);

CREATE INDEX IF NOT EXISTS idx_assumptions_project_status ON assumptions(project_id, status);
CREATE INDEX IF NOT EXISTS idx_assumptions_priority ON assumptions(priority);
CREATE INDEX IF NOT EXISTS idx_assumptions_source_fact ON assumptions(source_fact_id);

CREATE TABLE IF NOT EXISTS scope_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_category TEXT NOT NULL CHECK (scope_category IN ('siding', 'windows', 'roofing', 'decks_balconies', 'waterproofing', 'painting', 'general_conditions', 'doors', 'trim', 'other')),
  description TEXT NOT NULL,
  inclusion_status TEXT NOT NULL DEFAULT 'included' CHECK (inclusion_status IN ('included', 'alternate', 'allowance', 'excluded')),
  source_fact_id TEXT REFERENCES extracted_facts(id) ON DELETE SET NULL,
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  review_status TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'reviewed', 'approved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scope_items_project ON scope_items(project_id);
CREATE INDEX IF NOT EXISTS idx_scope_items_category ON scope_items(scope_category);
CREATE INDEX IF NOT EXISTS idx_scope_items_review_status ON scope_items(project_id, review_status);

CREATE TABLE IF NOT EXISTS takeoff_quantities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_item_id TEXT NOT NULL REFERENCES scope_items(id) ON DELETE CASCADE,
  quantity NUMERIC(14,4) NOT NULL CHECK (quantity >= 0),
  unit TEXT NOT NULL,
  measurement_method TEXT NOT NULL CHECK (measurement_method IN ('extracted', 'inferred', 'user_provided', 'measured', 'placeholder')),
  source_document_id TEXT REFERENCES input_documents(id) ON DELETE SET NULL,
  source_page TEXT,
  source_snippet TEXT,
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  confirmed_by TEXT,
  confirmed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT takeoff_confirmation_consistency CHECK (
    (confirmed = TRUE AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)
    OR confirmed = FALSE
  )
);

CREATE INDEX IF NOT EXISTS idx_takeoff_quantities_project ON takeoff_quantities(project_id);
CREATE INDEX IF NOT EXISTS idx_takeoff_quantities_scope_item ON takeoff_quantities(scope_item_id);
CREATE INDEX IF NOT EXISTS idx_takeoff_quantities_confirmed ON takeoff_quantities(project_id, confirmed);

CREATE TABLE IF NOT EXISTS estimate_line_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_item_id TEXT REFERENCES scope_items(id) ON DELETE SET NULL,
  takeoff_quantity_id TEXT REFERENCES takeoff_quantities(id) ON DELETE SET NULL,
  cost_item_id TEXT REFERENCES cost_items(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  quantity NUMERIC(14,4) NOT NULL CHECK (quantity >= 0),
  unit TEXT NOT NULL,
  material_cost NUMERIC(14,2) CHECK (material_cost IS NULL OR material_cost >= 0),
  labor_cost NUMERIC(14,2) CHECK (labor_cost IS NULL OR labor_cost >= 0),
  equipment_cost NUMERIC(14,2) CHECK (equipment_cost IS NULL OR equipment_cost >= 0),
  waste_cost NUMERIC(14,2) CHECK (waste_cost IS NULL OR waste_cost >= 0),
  subtotal NUMERIC(14,2) NOT NULL CHECK (subtotal >= 0),
  markup_pct NUMERIC(7,4) CHECK (markup_pct IS NULL OR markup_pct >= 0),
  contingency_pct NUMERIC(7,4) CHECK (contingency_pct IS NULL OR contingency_pct >= 0),
  total NUMERIC(14,2) NOT NULL CHECK (total >= 0),
  low_range_total NUMERIC(14,2) CHECK (low_range_total IS NULL OR low_range_total >= 0),
  high_range_total NUMERIC(14,2) CHECK (high_range_total IS NULL OR high_range_total >= 0),
  pricing_status TEXT NOT NULL DEFAULT 'draft' CHECK (pricing_status IN ('draft', 'blocked', 'reviewed', 'approved')),
  override_reason TEXT,
  confidence NUMERIC(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT estimate_line_range_order CHECK (
    low_range_total IS NULL OR high_range_total IS NULL OR low_range_total <= high_range_total
  )
);

CREATE INDEX IF NOT EXISTS idx_estimate_line_items_project ON estimate_line_items(project_id);
CREATE INDEX IF NOT EXISTS idx_estimate_line_items_status ON estimate_line_items(project_id, pricing_status);
CREATE INDEX IF NOT EXISTS idx_estimate_line_items_scope_item ON estimate_line_items(scope_item_id);
CREATE INDEX IF NOT EXISTS idx_estimate_line_items_cost_item ON estimate_line_items(cost_item_id);

CREATE TABLE IF NOT EXISTS exclusions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_category TEXT NOT NULL,
  statement TEXT NOT NULL,
  client_facing BOOLEAN NOT NULL DEFAULT TRUE,
  source_type TEXT CHECK (source_type IS NULL OR source_type IN ('fact', 'assumption', 'risk', 'manual')),
  source_id TEXT,
  review_status TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'reviewed', 'approved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exclusions_project ON exclusions(project_id);
CREATE INDEX IF NOT EXISTS idx_exclusions_review_status ON exclusions(project_id, review_status);
CREATE INDEX IF NOT EXISTS idx_exclusions_client_facing ON exclusions(project_id, client_facing);

CREATE TABLE IF NOT EXISTS risk_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  risk_category TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  probability TEXT NOT NULL CHECK (probability IN ('low', 'medium', 'high')),
  pricing_impact TEXT,
  confidence_impact NUMERIC(5,4) CHECK (confidence_impact IS NULL OR (confidence_impact >= 0 AND confidence_impact <= 1)),
  mitigation TEXT,
  owner_role TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_risk_items_project ON risk_items(project_id);
CREATE INDEX IF NOT EXISTS idx_risk_items_status ON risk_items(project_id, status);
CREATE INDEX IF NOT EXISTS idx_risk_items_severity ON risk_items(project_id, severity);

CREATE TABLE IF NOT EXISTS approval_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  approver TEXT NOT NULL,
  approver_role TEXT NOT NULL CHECK (approver_role = 'lead_estimator'),
  approved_total NUMERIC(14,2) NOT NULL CHECK (approved_total >= 0),
  low_range_total NUMERIC(14,2) CHECK (low_range_total IS NULL OR low_range_total >= 0),
  high_range_total NUMERIC(14,2) CHECK (high_range_total IS NULL OR high_range_total >= 0),
  approval_notes TEXT,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  package_version INTEGER NOT NULL CHECK (package_version > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT approval_range_order CHECK (
    low_range_total IS NULL OR high_range_total IS NULL OR low_range_total <= high_range_total
  ),
  CONSTRAINT unique_approval_package_version UNIQUE (project_id, package_version)
);

CREATE INDEX IF NOT EXISTS idx_approval_records_project ON approval_records(project_id);
CREATE INDEX IF NOT EXISTS idx_approval_records_approved_at ON approval_records(approved_at DESC);

CREATE TABLE IF NOT EXISTS output_artifacts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  approval_record_id TEXT REFERENCES approval_records(id) ON DELETE SET NULL,
  artifact_type TEXT NOT NULL CHECK (artifact_type IN ('pdf', 'markdown', 'spreadsheet', 'internal_review', 'other')),
  local_path TEXT NOT NULL,
  package_version INTEGER NOT NULL CHECK (package_version > 0),
  generated_by TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('generated', 'failed', 'draft')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_output_artifact_path UNIQUE (local_path)
);

CREATE INDEX IF NOT EXISTS idx_output_artifacts_project ON output_artifacts(project_id);
CREATE INDEX IF NOT EXISTS idx_output_artifacts_approval ON output_artifacts(approval_record_id);
CREATE INDEX IF NOT EXISTS idx_output_artifacts_package ON output_artifacts(project_id, package_version);

CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES estimate_projects(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor TEXT,
  summary TEXT NOT NULL,
  payload_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_events_project_time ON activity_events(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_events_type_time ON activity_events(event_type, created_at DESC);

DROP TRIGGER IF EXISTS set_estimate_projects_updated_at ON estimate_projects;
CREATE TRIGGER set_estimate_projects_updated_at BEFORE UPDATE ON estimate_projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_input_documents_updated_at ON input_documents;
CREATE TRIGGER set_input_documents_updated_at BEFORE UPDATE ON input_documents FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_extracted_facts_updated_at ON extracted_facts;
CREATE TRIGGER set_extracted_facts_updated_at BEFORE UPDATE ON extracted_facts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_cost_library_versions_updated_at ON cost_library_versions;
CREATE TRIGGER set_cost_library_versions_updated_at BEFORE UPDATE ON cost_library_versions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_cost_items_updated_at ON cost_items;
CREATE TRIGGER set_cost_items_updated_at BEFORE UPDATE ON cost_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_assumptions_updated_at ON assumptions;
CREATE TRIGGER set_assumptions_updated_at BEFORE UPDATE ON assumptions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_scope_items_updated_at ON scope_items;
CREATE TRIGGER set_scope_items_updated_at BEFORE UPDATE ON scope_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_takeoff_quantities_updated_at ON takeoff_quantities;
CREATE TRIGGER set_takeoff_quantities_updated_at BEFORE UPDATE ON takeoff_quantities FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_estimate_line_items_updated_at ON estimate_line_items;
CREATE TRIGGER set_estimate_line_items_updated_at BEFORE UPDATE ON estimate_line_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_exclusions_updated_at ON exclusions;
CREATE TRIGGER set_exclusions_updated_at BEFORE UPDATE ON exclusions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_risk_items_updated_at ON risk_items;
CREATE TRIGGER set_risk_items_updated_at BEFORE UPDATE ON risk_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_approval_records_updated_at ON approval_records;
CREATE TRIGGER set_approval_records_updated_at BEFORE UPDATE ON approval_records FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_output_artifacts_updated_at ON output_artifacts;
CREATE TRIGGER set_output_artifacts_updated_at BEFORE UPDATE ON output_artifacts FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS set_activity_events_updated_at ON activity_events;
CREATE TRIGGER set_activity_events_updated_at BEFORE UPDATE ON activity_events FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
