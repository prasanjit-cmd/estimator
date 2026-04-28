# Product Requirements Document — Estimator

## Problem Statement

Multifamily exterior renovation estimating requires a lead estimator, PM, or sales rep to interpret incomplete project briefs, PDFs, drawings, photos, spreadsheets, and assumptions across many exterior scopes. Missed exclusions and unclear assumptions create bid risk, margin erosion, client disputes, and rework during internal review.

Estimator solves this by turning local project inputs into a structured draft estimate package: scope breakdown, takeoff assumptions, labor/material pricing from a user-uploaded cost library, exclusions, risks, confidence ranges, client-ready outputs, and an internal review summary. It stays local-first for the prototype and requires lead-estimator approval before final pricing.

---

## Target Users

- **Lead estimator**: owns final pricing approval, reviews assumptions, validates quantities, adjusts markups/contingencies, and releases the client-ready package.
- **Project managers**: prepare or review early budget ranges, identify operational constraints, add site/access/schedule assumptions, and help resolve missing scope details.
- **Sales reps**: intake project briefs, upload available documents/photos, generate early draft estimate packages, and route unresolved assumptions to the lead estimator.

---

## Core Capabilities

1. **Project intake and document ingestion**
   - Accept pasted project briefs, uploaded PDFs, photos, drawings/plans, and spreadsheets.
   - Extract usable text, tables, schedules, and candidate scope details locally.
   - Track every extracted fact back to its source file/page/sheet/user answer.

2. **Missing-assumption discovery**
   - Ask targeted follow-up questions when information is missing or ambiguous.
   - Prioritize questions that affect exclusions, pricing, confidence, or lead-estimator approval.
   - Maintain a visible unresolved-assumptions queue.

3. **Scope decomposition for multifamily exterior renovation**
   - Break projects into siding, windows, roofing, decks/balconies, waterproofing, painting, and general conditions.
   - Identify likely alternates, allowances, exclusions, and owner/client decisions.
   - Support both early budget-range and detailed review workflows.

4. **Draft takeoff and quantity register**
   - Create candidate quantities from text, tables, drawings, photos, and user-entered values.
   - Mark each quantity as measured, extracted, inferred, user-provided, or placeholder.
   - Require human confirmation for uncertain or AI-derived quantities before final approval.

5. **Local cost-library pricing**
   - Ingest a user-uploaded spreadsheet as the local cost library.
   - Match scope items to cost-library items, assemblies, labor rates, waste factors, production rates, and markups where available.
   - Show stale, missing, or manually overridden cost items.

6. **Exclusions, risks, and confidence ranges**
   - Generate draft exclusions and clarifications by scope.
   - Highlight risk drivers such as hidden substrate damage, access/scaffolding, occupied-property constraints, weather windows, hazardous materials, waterproofing interfaces, and uncertain takeoff scale.
   - Provide confidence ranges at line-item and estimate-package level.

7. **Client-ready and internal outputs**
   - Produce client-ready estimate package outputs in PDF, Markdown, and spreadsheet formats.
   - Produce an internal review summary for the lead estimator showing blockers, assumptions, risk items, cost-library gaps, and approval status.
   - Prevent final pricing status until lead-estimator approval is recorded.

---

## User Flows

### Flow 1 — Sales rep creates an early draft estimate

1. Sales rep creates a new estimate project.
2. Sales rep pastes the project brief and uploads PDFs/photos/drawings/spreadsheets.
3. Estimator extracts project facts, document metadata, candidate scope items, and possible quantities.
4. Estimator asks focused questions for missing assumptions that affect exclusions or range.
5. Sales rep answers what they know and flags unknowns for PM/lead estimator.
6. Estimator creates a draft estimate with placeholder pricing or cost-library matches.
7. Estimator marks the package as **Draft — Not Approved** and routes it to lead-estimator review.

### Flow 2 — PM enriches site and operational assumptions

1. PM opens the project dashboard and reviews unresolved assumptions.
2. PM adds site/access/schedule constraints such as occupied buildings, lift access, work hours, staging, tenant coordination, and weather limitations.
3. Estimator updates exclusions, general conditions, risk notes, confidence ranges, and pricing impacts.
4. PM exports an internal draft if needed but cannot approve final pricing.

### Flow 3 — Lead estimator reviews and approves final pricing

1. Lead estimator opens the internal review summary.
2. Estimator shows unresolved assumptions, low-confidence quantities, cost-library gaps, stale prices, exclusions, alternates, and margin/contingency assumptions.
3. Lead estimator edits line items, confirms quantities, resolves assumptions, adjusts markups/contingency, and approves or rejects pricing.
4. Once approved, Estimator marks the estimate as **Approved for Client Package**.
5. Estimator generates PDF, Markdown, and spreadsheet outputs.

### Flow 4 — User uploads/updates local cost library

1. User uploads a spreadsheet with cost items, assemblies, units, labor rates, materials, equipment, waste factors, production rates, effective date, and notes.
2. Estimator validates required columns and flags missing or duplicate identifiers.
3. Estimator imports a new version of the cost library.
4. Existing draft estimates keep their original cost-library version unless the user explicitly reprices.
5. Estimator logs changed prices and affected estimate line items.

### Flow 5 — Estimate revision after new documents

1. User uploads revised drawings, photos, or spreadsheets.
2. Estimator extracts new information and compares it with previous project facts where possible.
3. Estimator flags changed assumptions, added/removed scope, quantity deltas, and pricing impacts.
4. Lead estimator reviews the revision before any approved package is regenerated.

---

## Channels & Integrations

- **Primary channel**: OpenClaw chat interface for intake, Q&A, and guided estimate drafting.
- **Mission Control dashboard**: project list, estimate detail, assumptions, takeoff, pricing, exclusions, risks, review, and outputs.
- **File uploads**: local-first handling of PDFs, images/photos, drawings/plans, spreadsheets, and pasted text.
- **External integrations**: none in prototype. Future integrations with RSMeans, Procore, STACK, PlanSwift, Togal, supplier quotes, or cloud storage require explicit configuration and separate approval.

---

## Data Requirements

### Entities

- **Estimate project**: project name, client/property, location, building count, units, story count, renovation type, status, creator, lead estimator, dates.
- **Input document**: file name, file type, local path, hash, page/sheet count, uploaded by, upload timestamp, extraction status.
- **Extracted fact**: normalized fact type, value, source document/page/sheet/snippet, extraction method, confidence, review status.
- **Assumption/question**: question, category, importance, answer, answered by, source, impact, status.
- **Scope item**: category, description, inclusion/exclusion status, source, related assumptions, confidence.
- **Takeoff quantity**: scope item, unit, quantity, measurement method, source, confidence, confirmed flag, reviewer.
- **Cost library version**: uploaded spreadsheet metadata, effective date, imported by, validation result.
- **Cost item / assembly**: code, description, scope category, unit, material cost, labor rate, equipment cost, production rate, waste factor, notes.
- **Estimate line item**: scope item, quantity, unit cost, labor/material/equipment breakdown, markup, contingency, total, cost-library source, override reason.
- **Exclusion / clarification**: scope category, statement, client-facing flag, risk link, review status.
- **Risk item**: risk category, severity, probability, pricing impact, confidence impact, mitigation, owner.
- **Approval record**: approver, approval timestamp, approved totals, approval notes, package version.
- **Output artifact**: PDF/Markdown/spreadsheet path, generated timestamp, package version, approval status.

### Volumes and Frequency

- Prototype should support dozens to hundreds of estimate projects locally.
- Typical project may include 5–50 uploaded files, 20–300 extracted facts, 10–150 line items, and 10–50 assumptions/exclusions.
- Cost-library spreadsheets may contain hundreds to thousands of rows.
- Updates occur manually when users upload documents, answer questions, import cost libraries, or generate outputs.

---

## Dashboard Requirements

### Page: Estimate Projects

- Metric cards: active drafts, estimates awaiting lead review, approved packages, unresolved high-risk assumptions.
- Data table: project name, client/property, status, total range, lead estimator, last updated, blockers.
- Filters: status, creator, scope type, approval state, date range.

### Page: Estimate Detail

- Header summary: project facts, status, draft total, approved total, confidence range, approval state.
- Scope breakdown table: siding, windows, roofing, decks/balconies, waterproofing, painting, general conditions.
- Activity feed: uploads, extracted facts, user answers, pricing changes, approval events.

### Page: Documents & Extraction

- File table: file name, type, upload date, extraction status, pages/sheets, confidence.
- Extracted facts table: fact, source, confidence, review status.
- Document preview links where available.

### Page: Assumptions & Questions

- Open questions table: question, category, impact, owner, status.
- Answered assumptions table: answer, source, last updated, downstream affected line items.
- Metric cards: unresolved critical assumptions, low-confidence facts, stale assumptions.

### Page: Takeoff

- Quantity register: scope, item, quantity, unit, method, source, confidence, confirmed status.
- Charts: quantity by scope category; low-confidence quantities by source type.
- Review controls: confirm, edit, mark placeholder, request clarification.

### Page: Pricing

- Line-item table: description, quantity, unit, material/labor/equipment breakdown, markup, contingency, total, cost source.
- Metric cards: subtotal, contingency, overhead/margin, estimate range, missing-cost count.
- Warnings: stale cost items, missing assemblies, manual overrides, unconfirmed quantities.

### Page: Exclusions & Risks

- Exclusions table: client-facing statement, category, source/trigger, review status.
- Risk matrix: risk item, severity, probability, pricing impact, mitigation, owner.
- Focus metric: missed-exclusion prevention checklist completion.

### Page: Lead Review & Outputs

- Approval checklist: all critical assumptions resolved, quantities confirmed, cost-library gaps resolved, exclusions reviewed, risks acknowledged.
- Internal review summary: blockers, recommended changes, low-confidence drivers, pricing range rationale.
- Output artifacts: PDF, Markdown, spreadsheet generation status and download links.

---

## Memory & Context

Estimator should remember:

- User-uploaded cost-library versions and mapping patterns.
- Common company-preferred exclusions, clarifications, waste factors, markups, production rates, and review checklist patterns.
- Prior approved estimates and reusable scope assemblies where the user explicitly permits reuse.
- Project-specific assumptions, decisions, revisions, and approval history.
- User role context: lead estimator approval authority versus PM/sales draft contributors.

Estimator should not silently reuse sensitive client data across unrelated projects without traceability. Reused assumptions must show their source and allow editing.

---

## Success Criteria

Primary success criterion:

- **Fewer missed exclusions**: each draft estimate includes a scope-specific exclusion/clarification checklist, unresolved-exclusion warnings, and lead-estimator review before final pricing.

Additional success criteria:

- Users can create a structured draft estimate from pasted brief plus uploaded local files.
- Every estimate line item has traceable source, quantity method, cost-library source, and confidence status.
- Lead estimator can identify blockers in under five minutes from the internal review summary.
- Final client packages cannot be marked approved without lead-estimator approval.
- Client-ready outputs are generated in PDF, Markdown, and spreadsheet formats.
- Prototype remains local-first with no external integrations or cloud API dependencies unless explicitly configured.
