# Estimator

> Built with [Ruh.ai](https://ruh.ai) — digital employees with a soul.

## Quick Start

```bash
# Clone and install
git clone <repo-url>
cd estimator
cp .env.example .env  # fill in your credentials
npm install

# Start database and run migrations
docker-compose up -d postgres
npm run db:migrate

# Start the agent
npm run dev
```

## Skills

| Skill | Description |
|-------|-------------|
| Project Intake | Creates estimate projects, captures project metadata, pasted briefs, uploaded file references, and user role context. |
| Document Extraction | Locally parses PDFs, spreadsheets, photos, and drawings/plans into extracted facts with page, sheet, snippet, and confidence traceability. |
| Cost Library Import | Validates and imports strict user-uploaded cost-library spreadsheets, versions cost data, and records row-level validation errors. |
| Scope Breakdown | Classifies project facts into exterior renovation scope categories and creates scope items, alternates, allowances, and likely exclusions. |
| Assumption QA | Generates targeted missing-assumption questions and tracks answers, owners, impact, priority, and resolution status. |
| Takeoff Register | Builds draft quantity records with source traceability, method, confidence, and human confirmation status. |
| Pricing Engine | Matches takeoff quantities to local cost-library items and calculates materials, labor, equipment, waste, markup, contingency, totals, and ranges. |
| Exclusion and Risk Review | Generates exclusions, clarifications, risk items, confidence impacts, and the lead-estimator review checklist. |
| Approval and Output | Enforces lead-estimator-only final pricing approval and generates PDF, Markdown, spreadsheet, and internal review outputs. |

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `ESTIMATOR_DB_PATH` | Local SQLite database path for estimator structured data. | No |
| `ESTIMATOR_FILE_ROOT` | Local root for uploaded project documents and generated artifacts. | No |
| `ESTIMATOR_OUTPUT_ROOT` | Local root for generated PDF, Markdown, and spreadsheet estimate packages. | No |
| `ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS` | Number of days before imported cost library items are treated as stale. | No |
| `ESTIMATOR_REQUIRE_LEAD_APPROVAL` | Enforces lead-estimator-only final pricing approval. | No |
| `ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS` | Must remain false for this local-first prototype unless future integrations are explicitly configured. | No |
| `TESSERACT_CMD` | Optional path to the local Tesseract OCR binary if OCR is installed. | No |
| `ESTIMATOR_OCR_ENABLED` | Enables local OCR for scanned PDFs, drawings, and photos when Tesseract is available. | No |
| `ESTIMATOR_MAX_UPLOAD_MB` | Maximum accepted file size per uploaded document. | No |
| `ESTIMATOR_DEFAULT_MARKUP_PCT` | Fallback markup decimal used only when a cost-library item lacks markup. | No |

## Architecture

See `.openclaw/plan/PLAN.md` for the full architecture plan.
See `.openclaw/discovery/PRD.md` and `TRD.md` for requirements.
