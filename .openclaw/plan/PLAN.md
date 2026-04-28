# Architecture Plan — Estimator

## Architecture Mode
Single-agent architecture with skill-based workflow. No sub-agents are required because the TRD describes one estimator orchestrator performing a sequential workflow with clear skill boundaries.

## Skills
- **project-intake** — Creates estimate projects, captures project metadata, pasted briefs, uploaded file references, and user role context.
- **document-extraction** — Locally parses PDFs, spreadsheets, photos, and drawings/plans into extracted facts with page, sheet, snippet, and confidence traceability.
- **cost-library-import** — Validates and imports strict user-uploaded cost-library spreadsheets, versions cost data, and records row-level validation errors.
- **scope-breakdown** — Classifies project facts into exterior renovation scope categories and creates scope items, alternates, allowances, and likely exclusions.
- **assumption-qa** — Generates targeted missing-assumption questions and tracks answers, owners, impact, priority, and resolution status.
- **takeoff-register** — Builds draft quantity records with source traceability, method, confidence, and human confirmation status.
- **pricing-engine** — Matches takeoff quantities to local cost-library items and calculates materials, labor, equipment, waste, markup, contingency, totals, and ranges.
- **exclusion-risk-review** — Generates exclusions, clarifications, risk items, confidence impacts, and the lead-estimator review checklist.
- **approval-output** — Enforces lead-estimator-only final pricing approval and generates PDF, Markdown, spreadsheet, and internal review outputs.

## Workflow
- `create_estimate_project` → `project-intake`; writes: estimate_projects, input_documents, activity_events
- `upload_documents` → `document-extraction`; writes: input_documents, extracted_facts, activity_events, vector:estimator_project_documents
- `import_cost_library` → `cost-library-import`; writes: cost_library_versions, cost_items, activity_events, vector:estimator_cost_library_notes
- `after_document_extraction_or_assumption_answer` → `scope-breakdown`; writes: scope_items, exclusions, activity_events
- `after_scope_breakdown` → `assumption-qa`; writes: assumptions, activity_events
- `after_assumption_update_or_manual_refresh` → `takeoff-register`; writes: takeoff_quantities, activity_events
- `after_takeoff_or_cost_library_update` → `pricing-engine`; writes: estimate_line_items, activity_events
- `request_review_summary_or_after_pricing` → `exclusion-risk-review`; writes: exclusions, risk_items, activity_events
- `approve_final_pricing_or_generate_package` → `approval-output`; writes: approval_records, output_artifacts, activity_events, vector:estimator_approved_estimates

## Data Model
SQLite with 14 tables and 4 vector collections.
- `estimate_projects` — One estimate job and its overall status.
- `input_documents` — Uploaded local files and extraction state.
- `extracted_facts` — Normalized extracted project facts with source traceability.
- `cost_library_versions` — Immutable imports of strict local cost-library spreadsheets.
- `cost_items` — Unit cost and assembly records imported from a library version.
- `assumptions` — Open and answered estimate assumptions and targeted questions.
- `scope_items` — Exterior renovation scope lines before pricing.
- `takeoff_quantities` — Quantity register with source traceability and confirmation state.
- `estimate_line_items` — Priced estimate lines with cost source, ranges, and override audit.
- `exclusions` — Client-facing and internal exclusions or clarifications.
- `risk_items` — Internal risk register and confidence-impact records.
- `approval_records` — Append-only final pricing approval records.
- `output_artifacts` — Generated PDF, Markdown, and spreadsheet package files.
- `activity_events` — Cross-cutting audit trail for all project mutations.

## API Endpoints
- `GET /api/estimator/projects` — List estimate projects with status, totals, confidence range, blockers, and last updated.
- `POST /api/estimator/projects` — Create an estimate project.
- `GET /api/estimator/projects/:projectId` — Return project header, extracted summary, totals, approval status, and package versions.
- `GET /api/estimator/projects/:projectId/documents` — Return uploaded documents and extraction state.
- `POST /api/estimator/projects/:projectId/documents` — Register uploaded local files and start manual extraction workflow.
- `GET /api/estimator/projects/:projectId/facts` — Return extracted facts with source traceability.
- `POST /api/estimator/cost-libraries/import` — Import and validate strict cost-library spreadsheet.
- `GET /api/estimator/cost-libraries/:libraryVersionId/items` — Return imported cost items and validation metadata.
- `GET /api/estimator/projects/:projectId/assumptions` — Return open and answered assumptions.
- `POST /api/estimator/projects/:projectId/assumptions/:assumptionId/answer` — Record an assumption answer and affected downstream items.
- `GET /api/estimator/projects/:projectId/scope-items` — Return scope breakdown by category and inclusion status.
- `GET /api/estimator/projects/:projectId/takeoff` — Return quantity register with confidence and confirmation state.
- `PATCH /api/estimator/projects/:projectId/takeoff/:quantityId` — Edit or confirm a takeoff quantity.
- `GET /api/estimator/projects/:projectId/pricing` — Return estimate line items, cost source, range, warnings, and totals.
- `PATCH /api/estimator/projects/:projectId/pricing/:lineItemId` — Edit pricing, override reason, markup, contingency, or cost mapping.
- `GET /api/estimator/projects/:projectId/exclusions` — Return exclusions and clarifications.
- `GET /api/estimator/projects/:projectId/risks` — Return risk matrix.
- `GET /api/estimator/projects/:projectId/review-summary` — Return lead-estimator review checklist, blockers, pricing warnings, and internal summary.
- `POST /api/estimator/projects/:projectId/approve` — Lead-estimator-only final pricing approval.
- `POST /api/estimator/projects/:projectId/outputs/generate` — Generate PDF, Markdown, and spreadsheet artifacts with approval guardrails.
- `GET /api/estimator/projects/:projectId/outputs` — Return artifact links, timestamps, package versions, and approval status.

## Dashboard Pages
- `/estimator/projects` — Estimate Projects: Portfolio overview for drafts, review queue, approved packages, and blockers.
- `/estimator/projects/:projectId` — Estimate Detail: Project header, scope breakdown, totals, confidence range, approval state, and activity.
- `/estimator/projects/:projectId/documents` — Documents & Extraction: Uploaded files, extraction state, extracted facts, confidence, and source traceability.
- `/estimator/projects/:projectId/assumptions` — Assumptions & Questions: Open questions, answered assumptions, owner roles, priority, and downstream impact.
- `/estimator/projects/:projectId/takeoff` — Takeoff Register: Quantity register with source, method, confidence, and confirmation state.
- `/estimator/projects/:projectId/pricing` — Pricing: Line item pricing, totals, ranges, missing costs, stale costs, and overrides.
- `/estimator/projects/:projectId/exclusions-risks` — Exclusions & Risks: Client-facing exclusions, internal risk register, severity distribution, and hidden-condition flags.
- `/estimator/projects/:projectId/review` — Lead Review & Outputs: Approval checklist, internal review summary, approval history, and package artifacts.

## Triggers & Scheduling
Manual-only. No cron triggers, scheduled reminders, autonomous repricing, or webhooks are defined for the prototype.

## Environment Variables
- `ESTIMATOR_DB_PATH` (static_default) — Local SQLite database path for estimator structured data.
- `ESTIMATOR_FILE_ROOT` (static_default) — Local root for uploaded project documents and generated artifacts.
- `ESTIMATOR_OUTPUT_ROOT` (static_default) — Local root for generated PDF, Markdown, and spreadsheet estimate packages.
- `ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS` (static_default) — Number of days before imported cost library items are treated as stale.
- `ESTIMATOR_REQUIRE_LEAD_APPROVAL` (static_default) — Enforces lead-estimator-only final pricing approval.
- `ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS` (static_default) — Must remain false for this local-first prototype unless future integrations are explicitly configured.
- `TESSERACT_CMD` (static_default) — Optional path to the local Tesseract OCR binary if OCR is installed.
- `ESTIMATOR_OCR_ENABLED` (static_default) — Enables local OCR for scanned PDFs, drawings, and photos when Tesseract is available.
- `ESTIMATOR_MAX_UPLOAD_MB` (static_default) — Maximum accepted file size per uploaded document.
- `ESTIMATOR_DEFAULT_MARKUP_PCT` (static_default) — Fallback markup decimal used only when a cost-library item lacks markup.

## Guardrail Summary
- Local-first storage and processing by default.
- Strict cost-library spreadsheet import.
- Lead-estimator-only final approval.
- Draft outputs are marked unapproved unless an approval record exists.
- Unconfirmed quantities and critical blockers prevent final approval.
