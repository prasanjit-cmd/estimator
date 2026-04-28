# Research Brief — Estimator

## Key Findings

- Estimator should mirror professional preconstruction estimating flow: review bid package/project brief, perform takeoff, solicit or apply pricing, evaluate labor, identify insurance/bonding/overhead/contingency, and convert the estimate into a proposal. For this prototype, supplier solicitation is out of scope; the agent should use a local cost library and flag items requiring human quote follow-up.
- The prototype success metric is fewer missed exclusions. The product should therefore optimize for assumption capture, exclusion/risk checklists, confidence ranges, and lead-estimator review, not autonomous bid submission.
- Users include lead estimators, project managers, and sales reps. The UX must support both quick early budget ranges and lead-estimator-grade internal review.
- Scope coverage should include siding, windows, roofing, decks/balconies, waterproofing, and painting for multifamily exterior renovation projects.
- Input formats should include pasted briefs, uploaded PDFs, photos, drawings/plans, and spreadsheets. Local-first processing should use local file parsing/OCR where practical and require human confirmation for uncertain quantities.
- Actual dollar pricing is allowed from a local cost library, but final pricing requires human approval before a client-ready package is considered final.
- Commercial estimating tools emphasize takeoff speed, assemblies, line-item/material/labor pricing, regional cost factors, proposal output, and change comparison. Estimator should borrow those patterns while staying local-first and review-centered.

## Domain Workflow Notes

A strong estimate package for multifamily exterior renovation should include:

1. Intake summary: project name, property type, building count, location, story count, access constraints, occupancy constraints, schedule assumptions, document list.
2. Scope decomposition: siding, windows, roofing, decks/balconies, waterproofing, painting, plus general conditions and mobilization.
3. Takeoff assumptions: measured quantities, inferred quantities, unit of measure, document/page/source, confidence, and missing data.
4. Assemblies: material, waste factor, labor production rate, equipment, subcontractor allowance, crew assumptions, warranty/system assumptions.
5. Pricing: local cost library line items, alternates, allowances, contingency, overhead, margin, escalation, taxes/permits where applicable.
6. Exclusions and clarifications: work not included, owner-provided items, destructive investigation assumptions, hazardous material exclusions, substrate repair assumptions, access/lift assumptions, weather/working-hour constraints.
7. Risks and confidence ranges: key uncertainty drivers, high/low ranges, items requiring lead estimator review or site walk.
8. Outputs: client-ready estimate package and internal review summary.

## APIs & Services

This prototype should avoid external integrations until explicitly configured. Relevant local-first tools/services:

- Local file upload / workspace storage
  - Auth: OpenClaw local session permissions; no external API.
  - Data handled: PDFs, images/photos, drawings/plans, spreadsheets, pasted text.
  - Risk: construction documents may contain sensitive client/property data; keep local by default.

- PyMuPDF
  - Source: https://pymupdf.readthedocs.io/en/latest/
  - Use: high-performance local extraction, analysis, conversion, OCR recipes, images, annotations, drawing/graphics extraction from PDFs and other documents.
  - Auth/pricing/rate limits: local library; no API auth; no network rate limits.
  - Fit: good default PDF/document parser and page renderer for plans and uploaded bid packages.

- pdfplumber
  - Source: https://github.com/jsvine/pdfplumber
  - Use: local extraction of text, tables, rectangles, lines, curves, images, chars, and page metadata from machine-generated PDFs.
  - Auth/pricing/rate limits: local open-source library; no API auth; no network rate limits.
  - Fit: useful for extracting tables/schedules from specs, scopes, and bid forms; works best on machine-generated PDFs, not scans.

- Tesseract OCR
  - Source: https://tesseract-ocr.github.io/tessdoc/
  - Use: local OCR engine for extracting printed text from images/scanned documents; available via command line or API; supports many languages.
  - Auth/pricing/rate limits: local Apache 2.0 software; no API auth; no network rate limits.
  - Fit: fallback OCR for scanned PDFs, photos, and drawing sheets; output needs confidence checks and human review.

- Spreadsheet processing
  - Use: local XLSX/CSV parsing for cost libraries, historical estimates, bid forms, and vendor price sheets.
  - Auth/pricing/rate limits: local libraries; no external auth.
  - Fit: core path for the local cost library and estimate export/import.

- Optional future external systems, not for prototype unless configured:
  - RSMeans Data Online: provides cost data with material/labor/equipment/productivity, CSI keyword search, quarterly updates, and localization to 970+ North American locations. Useful later if the user configures licensed access.
  - Procore/STACK/PlanSwift/Togal-style integrations: useful later for project management, digital takeoff, and estimating workflows, but explicitly excluded from this local-first prototype.

## Existing Skills

ClawHub search results:

- `openclaw skills search estimator` and `openclaw skills search construction` returned ClawHub 429 rate-limit errors during this run, so no construction/estimator-specific skill could be verified.
- `openclaw skills search pdf` returned several relevant PDF skills: `pdf`, `nano-pdf`, `pdf-extract`, `pdf-generator`, `pdf-pro`, `pdf-processing`, and others. Most relevant for Estimator are PDF extraction and PDF generation capabilities.

## Competitor / Similar Tool Patterns

- RSMeans Data Online: cost database and estimating software with unit costs, assemblies, square-foot models, material/labor/equipment/productivity breakdowns, quarterly cost updates, and localized factors.
- Togal.ai: AI-powered construction takeoff, plan measurement, drawing comparison, and plan chat; markets speed and accuracy improvements for estimators.
- STACK: takeoff, estimating, proposals, plan/spec management, integrated items/assemblies, regional pricing, document control, and collaboration.
- PlanSwift: point-and-click takeoff; drag-and-drop parts/assemblies; material, waste, and labor calculations; export/report workflows.

## Best Practices for Estimator

- Treat every AI-derived quantity as a draft until accepted by a human, especially from photos, drawings, and scanned PDFs.
- Store source traceability for every assumption and quantity: input file, page/sheet, extracted text/snippet, user answer, confidence, and review status.
- Use CSI MasterFormat-style classification where helpful, but create exterior-renovation-specific categories so sales/PM users are not forced into unfamiliar codes.
- Separate client-facing estimate output from internal review output. The internal view should expose uncertainties, exclusions, risk drivers, confidence ranges, and unresolved assumptions.
- Require lead-estimator approval before final pricing and final package generation.
- Make exclusions a first-class workflow, not an afterthought, because the prototype success metric is reducing missed exclusions.
- Keep local cost libraries versioned and auditable: every estimate should record the cost library version, item source, waste factor, labor rate, production rate, markup, and override reason.
- Provide confidence ranges at both line-item and estimate level, based on document completeness, quantity certainty, pricing freshness, and unresolved assumptions.

## Risks & Considerations

- Automated takeoff from drawings/photos is high-risk for a prototype. The first version should extract candidate quantities and ask for confirmation rather than promise precise measurement.
- Pricing accuracy depends on the quality, freshness, and locality of the cost library. The agent must show cost source/version and stale-price warnings.
- Multifamily exterior renovation has site-condition risk: occupied buildings, access/lifts/scaffolding, substrate damage, water intrusion, hidden rot, HOA/owner constraints, tenant coordination, weather windows, and hazardous materials.
- Photos and scanned plans require OCR/vision confidence handling; OCR output may miss scale, dimensions, legends, or handwritten notes.
- Drawings/plans often need scale calibration. Without a confirmed scale or known dimension, quantities should be flagged as assumptions.
- No external integrations means vendor quotes, live material pricing, permitting data, and project-management sync are unavailable unless manually uploaded or entered.
- The dashboard must make unresolved assumptions and review blockers visible so PMs/sales reps do not mistake draft ranges for approved bids.

## Sources

- Procore, “Construction Cost Estimating: A Step-By-Step Guide”: https://www.procore.com/library/construction-estimating
- RSMeans Data Online product page: https://www.rsmeans.com/products/online
- PyMuPDF documentation: https://pymupdf.readthedocs.io/en/latest/
- pdfplumber GitHub documentation: https://github.com/jsvine/pdfplumber
- Tesseract OCR documentation: https://tesseract-ocr.github.io/tessdoc/
- CSI MasterFormat page: https://www.csiresources.org/standards/masterformat
- NIBS NBIMS page: https://www.nibs.org/nbims
- Togal.ai product page: https://www.togal.ai/
- STACK Takeoff & Estimating page: https://www.stackct.com/takeoff-and-estimating/
- PlanSwift product page: https://www.planswift.com/
