# Technical Requirements Document — Estimator

## Architecture Overview

Estimator is a local-first OpenClaw employee for multifamily exterior renovation estimates. It ingests user-provided project briefs and local files, extracts structured project facts, asks targeted assumption questions, builds draft takeoff and pricing records from a strict user-uploaded cost-library spreadsheet, and produces reviewable estimate packages. It uses local SQLite for structured data, local file storage for source documents and outputs, and vector collections for reusable estimating context and retrieval over project documents.

### Data Flow

1. User creates an estimate project in chat or Mission Control.
2. User pastes a project brief and uploads PDFs, photos, drawings/plans, spreadsheets, and the strict cost-library spreadsheet.
3. Document processing extracts text, tables, OCR text, page/sheet metadata, and candidate facts.
4. Scope analysis classifies work into siding, windows, roofing, decks/balconies, waterproofing, painting, and general conditions.
5. Estimator creates assumption questions for missing, low-confidence, or exclusion-sensitive details.
6. Draft takeoff entries are created with source traceability and confidence status.
7. Pricing matches confirmed or draft quantities to cost-library items and assemblies.
8. Risk/exclusion analysis creates client-facing exclusions and internal review warnings.
9. Lead estimator reviews, edits, confirms quantities, resolves blockers, and approves final pricing.
10. Estimator generates PDF, Markdown, and spreadsheet outputs only as approved/final when lead approval exists.

---

## Skills & Workflow

These are planned skill/workflow modules for the BUILD phase. Do not implement them during THINK.

1. `project-intake`
   - Creates estimate projects.
   - Captures project metadata, pasted briefs, uploaded files, and user role.
   - Normalizes initial scope and document list.

2. `document-extraction`
   - Parses PDFs, spreadsheets, photos, and drawings/plans locally.
   - Extracts text, tables, OCR results, page/sheet metadata, and candidate facts.
   - Stores source traceability for every extracted fact.

3. `cost-library-import`
   - Imports strict required-column spreadsheets.
   - Validates cost item schema, units, duplicate codes, effective dates, and missing cost components.
   - Versions each imported library.

4. `scope-breakdown`
   - Maps project facts into exterior renovation scopes.
   - Creates scope items, alternates, allowances, and likely exclusions.

5. `assumption-qa`
   - Generates targeted missing-assumption questions.
   - Tracks answers, owners, impacts, and resolution status.

6. `takeoff-register`
   - Builds draft quantity records.
   - Marks quantities as extracted, inferred, user-provided, measured, or placeholder.
   - Requires confirmation for uncertain or AI-derived quantities.

7. `pricing-engine`
   - Matches takeoff quantities to cost-library line items or assemblies.
   - Calculates material, labor, equipment, waste, overhead, markup, contingency, and ranges.
   - Flags stale costs, missing items, and manual overrides.

8. `exclusion-risk-review`
   - Generates and maintains exclusions, clarifications, and risk items.
   - Scores severity/probability and confidence impact.
   - Produces lead-estimator review checklist.

9. `approval-output`
   - Enforces lead-estimator-only final pricing approval.
   - Generates client-ready PDF, Markdown, and spreadsheet outputs.
   - Generates internal review summary.

### Execution Workflow

Manual-only triggers:

- `create_estimate_project` → `project-intake`
- `upload_documents` → `document-extraction` → `scope-breakdown` → `assumption-qa`
- `import_cost_library` → `cost-library-import`
- `answer_assumptions` → `scope-breakdown` → `takeoff-register` → `pricing-engine` → `exclusion-risk-review`
- `request_review_summary` → `exclusion-risk-review`
- `approve_final_pricing` → `approval-output`
- `generate_package` → `approval-output`

No scheduled reminders or autonomous background runs are required for the prototype.

---

## External APIs & Tools

Prototype integrations are local-first. No external network API is required.

### Local Libraries / CLI Tools

- **PyMuPDF**
  - Purpose: local PDF parsing, page rendering, text extraction, image extraction, annotations, drawing/graphics extraction, OCR recipe support.
  - Auth: none.
  - Rate limits: none beyond local CPU/memory.
  - Source: https://pymupdf.readthedocs.io/en/latest/

- **pdfplumber**
  - Purpose: machine-generated PDF text/table extraction, page object extraction, rectangle/line metadata useful for tables and schedules.
  - Auth: none.
  - Rate limits: none beyond local CPU/memory.
  - Source: https://github.com/jsvine/pdfplumber

- **Tesseract OCR**
  - Purpose: OCR for scanned PDFs, photos, and drawing snapshots.
  - Auth: none.
  - Rate limits: none beyond local CPU/memory.
  - Source: https://tesseract-ocr.github.io/tessdoc/

- **Spreadsheet parser/generator**
  - Purpose: import strict cost-library spreadsheets and export estimate packages.
  - Auth: none.
  - Rate limits: none.
  - Supported prototype formats: `.xlsx` and `.csv`.

- **PDF generator**
  - Purpose: generate client-ready PDF estimate package from approved package data.
  - Auth: none.
  - Rate limits: none.

### Explicitly Excluded Until Configured

- RSMeans Data Online.
- Procore.
- STACK.
- PlanSwift.
- Togal.ai.
- Supplier quote systems.
- Cloud document storage.
- Live material-pricing APIs.

---

## Database Schema

SQLite is the required prototype storage engine.

```sql
CREATE TABLE estimate_projects (
  id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  client_name TEXT,
  property_name TEXT,
  location TEXT,
  building_count INTEGER,
  unit_count INTEGER,
  story_count INTEGER,
  renovation_type TEXT DEFAULT 'multifamily_exterior',
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT,
  lead_estimator TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_estimate_projects_status ON estimate_projects(status);
CREATE INDEX idx_estimate_projects_updated_at ON estimate_projects(updated_at);

CREATE TABLE input_documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  local_path TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  page_count INTEGER,
  sheet_count INTEGER,
  uploaded_by TEXT,
  uploaded_at TEXT NOT NULL,
  extraction_status TEXT NOT NULL DEFAULT 'pending',
  extraction_confidence REAL,
  notes TEXT
);

CREATE INDEX idx_input_documents_project ON input_documents(project_id);
CREATE UNIQUE INDEX idx_input_documents_hash ON input_documents(project_id, file_hash);

CREATE TABLE extracted_facts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  document_id TEXT REFERENCES input_documents(id) ON DELETE SET NULL,
  fact_type TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  fact_value TEXT NOT NULL,
  source_page TEXT,
  source_snippet TEXT,
  extraction_method TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.5,
  review_status TEXT NOT NULL DEFAULT 'unreviewed',
  created_at TEXT NOT NULL
);

CREATE INDEX idx_extracted_facts_project ON extracted_facts(project_id);
CREATE INDEX idx_extracted_facts_type ON extracted_facts(fact_type, fact_key);

CREATE TABLE cost_library_versions (
  id TEXT PRIMARY KEY,
  library_name TEXT NOT NULL,
  source_file_name TEXT NOT NULL,
  source_file_hash TEXT NOT NULL,
  effective_date TEXT,
  imported_by TEXT,
  imported_at TEXT NOT NULL,
  validation_status TEXT NOT NULL,
  validation_errors_json TEXT DEFAULT '[]'
);

CREATE TABLE cost_items (
  id TEXT PRIMARY KEY,
  library_version_id TEXT NOT NULL REFERENCES cost_library_versions(id) ON DELETE CASCADE,
  item_code TEXT NOT NULL,
  description TEXT NOT NULL,
  scope_category TEXT NOT NULL,
  unit TEXT NOT NULL,
  material_unit_cost REAL DEFAULT 0,
  labor_unit_cost REAL DEFAULT 0,
  equipment_unit_cost REAL DEFAULT 0,
  production_rate REAL,
  waste_factor REAL DEFAULT 0,
  default_markup_pct REAL DEFAULT 0,
  notes TEXT,
  UNIQUE(library_version_id, item_code)
);

CREATE INDEX idx_cost_items_library ON cost_items(library_version_id);
CREATE INDEX idx_cost_items_scope ON cost_items(scope_category);

CREATE TABLE assumptions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  category TEXT NOT NULL,
  impact TEXT NOT NULL,
  owner_role TEXT,
  answer TEXT,
  answered_by TEXT,
  answered_at TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'medium',
  source_fact_id TEXT REFERENCES extracted_facts(id) ON DELETE SET NULL
);

CREATE INDEX idx_assumptions_project_status ON assumptions(project_id, status);
CREATE INDEX idx_assumptions_priority ON assumptions(priority);

CREATE TABLE scope_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_category TEXT NOT NULL,
  description TEXT NOT NULL,
  inclusion_status TEXT NOT NULL DEFAULT 'included',
  source_fact_id TEXT REFERENCES extracted_facts(id) ON DELETE SET NULL,
  confidence REAL NOT NULL DEFAULT 0.5,
  review_status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_scope_items_project ON scope_items(project_id);
CREATE INDEX idx_scope_items_category ON scope_items(scope_category);

CREATE TABLE takeoff_quantities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_item_id TEXT NOT NULL REFERENCES scope_items(id) ON DELETE CASCADE,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  measurement_method TEXT NOT NULL,
  source_document_id TEXT REFERENCES input_documents(id) ON DELETE SET NULL,
  source_page TEXT,
  source_snippet TEXT,
  confidence REAL NOT NULL DEFAULT 0.5,
  confirmed INTEGER NOT NULL DEFAULT 0,
  confirmed_by TEXT,
  confirmed_at TEXT,
  notes TEXT
);

CREATE INDEX idx_takeoff_quantities_project ON takeoff_quantities(project_id);
CREATE INDEX idx_takeoff_quantities_confirmed ON takeoff_quantities(project_id, confirmed);

CREATE TABLE estimate_line_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_item_id TEXT REFERENCES scope_items(id) ON DELETE SET NULL,
  takeoff_quantity_id TEXT REFERENCES takeoff_quantities(id) ON DELETE SET NULL,
  cost_item_id TEXT REFERENCES cost_items(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  material_cost REAL DEFAULT 0,
  labor_cost REAL DEFAULT 0,
  equipment_cost REAL DEFAULT 0,
  waste_cost REAL DEFAULT 0,
  subtotal REAL NOT NULL DEFAULT 0,
  markup_pct REAL DEFAULT 0,
  contingency_pct REAL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  low_range_total REAL,
  high_range_total REAL,
  pricing_status TEXT NOT NULL DEFAULT 'draft',
  override_reason TEXT,
  confidence REAL NOT NULL DEFAULT 0.5,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_estimate_line_items_project ON estimate_line_items(project_id);
CREATE INDEX idx_estimate_line_items_status ON estimate_line_items(project_id, pricing_status);

CREATE TABLE exclusions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  scope_category TEXT NOT NULL,
  statement TEXT NOT NULL,
  client_facing INTEGER NOT NULL DEFAULT 1,
  source_type TEXT,
  source_id TEXT,
  review_status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_exclusions_project ON exclusions(project_id);
CREATE INDEX idx_exclusions_review_status ON exclusions(project_id, review_status);

CREATE TABLE risk_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  risk_category TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL,
  probability TEXT NOT NULL,
  pricing_impact TEXT,
  confidence_impact REAL DEFAULT 0,
  mitigation TEXT,
  owner_role TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_risk_items_project ON risk_items(project_id);
CREATE INDEX idx_risk_items_status ON risk_items(project_id, status);

CREATE TABLE approval_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  approver TEXT NOT NULL,
  approver_role TEXT NOT NULL,
  approved_total REAL NOT NULL,
  low_range_total REAL,
  high_range_total REAL,
  approval_notes TEXT,
  approved_at TEXT NOT NULL,
  package_version INTEGER NOT NULL
);

CREATE INDEX idx_approval_records_project ON approval_records(project_id);

CREATE TABLE output_artifacts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES estimate_projects(id) ON DELETE CASCADE,
  approval_record_id TEXT REFERENCES approval_records(id) ON DELETE SET NULL,
  artifact_type TEXT NOT NULL,
  local_path TEXT NOT NULL,
  package_version INTEGER NOT NULL,
  generated_by TEXT,
  generated_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'generated'
);

CREATE INDEX idx_output_artifacts_project ON output_artifacts(project_id);

CREATE TABLE activity_events (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES estimate_projects(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor TEXT,
  summary TEXT NOT NULL,
  payload_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX idx_activity_events_project_time ON activity_events(project_id, created_at);
```

---

## Cost Library Spreadsheet Schema

Strict required columns for prototype import:

| Column | Required | Example | Notes |
|---|---:|---|---|
| `item_code` | yes | `SID-FC-001` | Unique within library version |
| `description` | yes | `Fiber cement siding install` | Human-readable line item |
| `scope_category` | yes | `siding` | One of siding, windows, roofing, decks_balconies, waterproofing, painting, general_conditions |
| `unit` | yes | `SF` | Unit used for takeoff and pricing |
| `material_unit_cost` | yes | `6.25` | Numeric, may be 0 |
| `labor_unit_cost` | yes | `4.75` | Numeric, may be 0 |
| `equipment_unit_cost` | yes | `0.50` | Numeric, may be 0 |
| `production_rate` | no | `120` | Units per crew-day/hour, user-defined convention |
| `waste_factor` | yes | `0.10` | Decimal percent |
| `default_markup_pct` | yes | `0.15` | Decimal percent |
| `effective_date` | yes | `2026-04-01` | Used for stale-cost warnings |
| `notes` | no | `Assumes occupied multifamily access` | Import notes |

Rows with missing required columns, duplicate `item_code`, invalid numeric values, or unsupported `scope_category` fail validation.

---

## API Endpoints

Custom endpoints exposed by the agent runtime for Mission Control/dashboard components.

### Projects

- `GET /api/estimator/projects`
  - Returns project list with status, totals, confidence range, blockers, and last updated.
  - Consumed by Estimate Projects page.

- `POST /api/estimator/projects`
  - Creates an estimate project.
  - Request: `{ project_name, client_name, property_name, location, created_by, lead_estimator }`
  - Response: `{ project_id, status }`

- `GET /api/estimator/projects/:projectId`
  - Returns project header, extracted summary, totals, approval status, and package versions.
  - Consumed by Estimate Detail page.

### Documents

- `GET /api/estimator/projects/:projectId/documents`
  - Returns uploaded documents, extraction status, and confidence.

- `POST /api/estimator/projects/:projectId/documents`
  - Registers uploaded local files and starts manual extraction workflow.
  - Response: `{ document_ids, extraction_status }`

- `GET /api/estimator/projects/:projectId/facts`
  - Returns extracted facts with source traceability.

### Cost Library

- `POST /api/estimator/cost-libraries/import`
  - Imports strict spreadsheet cost library.
  - Response: `{ library_version_id, validation_status, validation_errors }`

- `GET /api/estimator/cost-libraries/:libraryVersionId/items`
  - Returns imported cost items and validation metadata.

### Assumptions and Scope

- `GET /api/estimator/projects/:projectId/assumptions`
  - Returns open and answered assumptions.

- `POST /api/estimator/projects/:projectId/assumptions/:assumptionId/answer`
  - Records answer and affected downstream items.

- `GET /api/estimator/projects/:projectId/scope-items`
  - Returns scope breakdown by category and inclusion status.

### Takeoff and Pricing

- `GET /api/estimator/projects/:projectId/takeoff`
  - Returns quantity register with confidence and confirmation status.

- `PATCH /api/estimator/projects/:projectId/takeoff/:quantityId`
  - Edits or confirms quantity.

- `GET /api/estimator/projects/:projectId/pricing`
  - Returns line items, cost source, range, warnings, and totals.

- `PATCH /api/estimator/projects/:projectId/pricing/:lineItemId`
  - Edits line item, override reason, markup, contingency, or cost mapping.

### Exclusions, Risks, Review

- `GET /api/estimator/projects/:projectId/exclusions`
  - Returns exclusions and clarifications.

- `GET /api/estimator/projects/:projectId/risks`
  - Returns risk matrix.

- `GET /api/estimator/projects/:projectId/review-summary`
  - Returns lead-estimator review checklist, blockers, pricing warnings, and internal summary.

- `POST /api/estimator/projects/:projectId/approve`
  - Lead-estimator-only final pricing approval.
  - Request: `{ approver, approver_role, approval_notes }`
  - Guardrail: reject if `approver_role != 'lead_estimator'` or critical blockers remain.

### Outputs

- `POST /api/estimator/projects/:projectId/outputs/generate`
  - Generates PDF, Markdown, and spreadsheet artifacts.
  - Guardrail: final outputs require an approval record; draft outputs are watermarked/marked draft.

- `GET /api/estimator/projects/:projectId/outputs`
  - Returns artifact links, generated timestamps, package versions, and approval status.

---

## Dashboard Pages

### `/estimator/projects` — Estimate Projects

Components:

- `metric-cards`
  - Active drafts: count from `estimate_projects.status = 'draft'`.
  - Awaiting lead review: count from projects with open review blockers or unapproved pricing.
  - Approved packages: count from `approval_records`.
  - Critical unresolved assumptions: count from `assumptions.priority = 'critical' AND status = 'open'`.
- `data-table`
  - Project name, client/property, status, current total range, lead estimator, last updated, blockers.
  - Data source: `GET /api/estimator/projects`.

### `/estimator/projects/:projectId` — Estimate Detail

Components:

- `metric-cards`
  - Draft total, low/high range, confidence, approval state.
- `data-table`
  - Scope breakdown by category.
  - Data source: `GET /api/estimator/projects/:projectId/scope-items`.
- `activity-feed`
  - Uploads, extraction, assumptions, pricing edits, approvals.
  - Data source: `activity_events`.

### `/estimator/projects/:projectId/documents` — Documents & Extraction

Components:

- `data-table`
  - Documents with extraction status, pages/sheets, confidence.
- `data-table`
  - Extracted facts with source page/snippet and review status.
- `metric-cards`
  - Files uploaded, facts extracted, low-confidence facts.

### `/estimator/projects/:projectId/assumptions` — Assumptions & Questions

Components:

- `data-table`
  - Open questions by priority, category, owner, impact.
- `data-table`
  - Answered assumptions and affected line items.
- `metric-cards`
  - Critical open assumptions, answered today, unresolved exclusion-related assumptions.

### `/estimator/projects/:projectId/takeoff` — Takeoff Register

Components:

- `data-table`
  - Scope, item, quantity, unit, method, source, confidence, confirmed.
- `bar-chart`
  - Quantity count by scope category.
- `pie-chart`
  - Quantity source type: extracted, inferred, user-provided, measured, placeholder.

### `/estimator/projects/:projectId/pricing` — Pricing

Components:

- `metric-cards`
  - Subtotal, contingency, markup, total, range, missing-cost count.
- `data-table`
  - Line item pricing with material/labor/equipment/waste/markup/contingency.
- `bar-chart`
  - Total by scope category.
- `activity-feed`
  - Pricing overrides and cost-library changes.

### `/estimator/projects/:projectId/exclusions-risks` — Exclusions & Risks

Components:

- `data-table`
  - Client-facing exclusions and clarifications.
- `data-table`
  - Internal risk register.
- `bar-chart`
  - Risk count by severity.
- `metric-cards`
  - Exclusions reviewed, risks open, high-severity risks, hidden-condition flags.

### `/estimator/projects/:projectId/review` — Lead Review & Outputs

Components:

- `metric-cards`
  - Approval readiness, critical blockers, unconfirmed quantities, missing costs.
- `data-table`
  - Review checklist.
- `activity-feed`
  - Approval history and output generation.
- `data-table`
  - PDF, Markdown, and spreadsheet artifacts.

---

## Vector Collections

1. `estimator_project_documents`
   - Embeds extracted document text, OCR snippets, schedule/table text, and relevant source metadata.
   - Created/updated when documents are manually uploaded and extracted.
   - Used to answer project-specific questions with source citations.

2. `estimator_approved_estimates`
   - Embeds approved scope summaries, exclusions, risk patterns, and final internal review summaries.
   - Updated after lead-estimator approval.
   - Used to suggest reusable exclusions and assumptions with source traceability.

3. `estimator_cost_library_notes`
   - Embeds cost item descriptions, notes, assembly assumptions, and mapping aliases from imported cost-library versions.
   - Updated on cost-library import.
   - Used to match natural-language scope items to strict cost item codes.

4. `estimator_company_standards`
   - Embeds user-approved estimating standards, preferred exclusions, markup conventions, and review checklist language.
   - Updated only when user explicitly records company standards.
   - Used to keep outputs consistent across estimates.

---

## Triggers & Scheduling

Prototype trigger policy: manual user action only.

- No cron jobs.
- No scheduled reminders.
- No autonomous background repricing.
- No external webhooks.

Manual triggers:

- New project creation.
- File upload/extraction.
- Cost-library import.
- Assumption answer.
- Draft estimate refresh.
- Review summary generation.
- Lead-estimator approval.
- Output generation.

If reminders are added later, they should be configurable and disabled by default.

---

## Environment Variables

Required local prototype variables:

- `ESTIMATOR_DB_PATH`
  - Description: SQLite database path.
  - Example: `/root/.openclaw/workspace/estimator.sqlite`

- `ESTIMATOR_FILE_ROOT`
  - Description: Local root for uploaded documents and generated artifacts.
  - Example: `/root/.openclaw/workspace/estimator-files`

- `ESTIMATOR_OUTPUT_ROOT`
  - Description: Local root for PDF, Markdown, and spreadsheet outputs.
  - Example: `/root/.openclaw/workspace/estimator-files/outputs`

- `ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS`
  - Description: Threshold for stale-cost warnings.
  - Example: `90`

- `ESTIMATOR_REQUIRE_LEAD_APPROVAL`
  - Description: Enforces lead-estimator-only final pricing approval.
  - Example: `true`

- `ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS`
  - Description: Must remain false for prototype unless explicitly configured later.
  - Example: `false`

Optional local tool variables:

- `TESSERACT_CMD`
  - Description: Path to Tesseract binary if OCR is installed.
  - Example: `/usr/bin/tesseract`

- `ESTIMATOR_OCR_ENABLED`
  - Description: Enables local OCR for scanned PDFs/photos when available.
  - Example: `true`

- `ESTIMATOR_MAX_UPLOAD_MB`
  - Description: Maximum accepted file size per upload.
  - Example: `100`

- `ESTIMATOR_DEFAULT_MARKUP_PCT`
  - Description: Fallback markup when cost library item lacks markup, though strict import should usually provide it.
  - Example: `0.15`

No OAuth, cloud API keys, service accounts, developer tokens, or external credentials are required for the prototype.

---

## Error Handling & Guardrails

### Local-first guardrails

- Do not call external APIs unless `ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS=true` and a future integration is explicitly configured.
- Store documents, extracted text, estimate data, and outputs locally.
- Preserve file hash and local path for auditability.

### Approval guardrails

- Final pricing approval requires `approver_role = lead_estimator`.
- PMs and sales reps may create drafts and answer assumptions but cannot mark pricing final.
- Generated draft outputs must be visibly marked `Draft — Not Approved`.
- Final client-ready package generation requires an approval record.

### Cost-library guardrails

- Strict spreadsheet validation is required before import.
- Missing required columns, duplicate item codes, invalid numeric fields, or unsupported scope categories fail import.
- Each estimate line item records the cost-library version and source cost item.
- Manual overrides require an override reason.
- Stale cost-library items trigger warnings based on `ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS`.

### Quantity and takeoff guardrails

- AI-derived, OCR-derived, inferred, or photo/drawing-derived quantities start unconfirmed.
- Any unconfirmed quantity blocks final approval if it affects final pricing.
- Missing drawing scale or uncertain measurement source lowers confidence and creates an assumption question.
- Source traceability is required for every quantity except explicitly user-entered placeholders.

### Exclusion/risk guardrails

- Each estimate must run the exclusion/risk checklist before review.
- High-severity open risks block final approval unless the lead estimator explicitly acknowledges them.
- Client-facing exclusions must be reviewed before final package generation.
- Hidden-condition exclusions should be suggested for substrate damage, water intrusion, hazardous materials, access constraints, weather delays, tenant coordination, and concealed framing/rot unless contradicted by project documents.

### Processing errors

- Document extraction failures should preserve the uploaded file and create a user-visible extraction error.
- OCR failures should fall back to manual assumption questions, not silent omission.
- Spreadsheet import failures should return row-level validation errors.
- Output generation failures should preserve prior approved artifacts and log the failed package version attempt.

### Retry policy

- Local parsing failures: one automatic retry with lower-complexity extraction mode, then surface error.
- OCR failures: no repeated OCR loop; ask user to provide clearer file or manual details.
- Output generation: one retry, then mark artifact status `failed` with error details.

### Auditability

- All project mutations create `activity_events` rows.
- Approval records are append-only.
- Cost-library versions are immutable after import.
- Regenerated packages receive incremented package versions.
