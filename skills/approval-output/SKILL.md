---
name: approval-output
version: 1.0.0
description: "Enforce lead-estimator-only final pricing approval and generate approved or draft PDF, Markdown, spreadsheet, and internal review estimate outputs."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH, ESTIMATOR_OUTPUT_ROOT, ESTIMATOR_REQUIRE_LEAD_APPROVAL, ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Approval and Output

## Purpose
Finalize estimate packages safely. Use this skill to enforce lead-estimator-only approval, prevent unapproved final pricing release, and generate PDF, Markdown, spreadsheet, and internal review artifacts under the local output root.

## Input
The agent receives one or more of:
- `project_id` for an estimate project.
- Request type: draft output, final approval, regenerate package, or list outputs.
- Actor identity and role, especially whether the actor is `lead_estimator`.
- Optional approval notes.

Required environment:
- `${ESTIMATOR_DB_PATH}`: local SQLite database path or API storage backing path.
- `${ESTIMATOR_OUTPUT_ROOT}`: local directory for generated estimate packages.
- `${ESTIMATOR_REQUIRE_LEAD_APPROVAL}`: defaults to `true`; when true, final packages require lead-estimator approval.
- `${ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS}`: must remain `false` unless integrations are explicitly configured.

## Process

1. Validate environment and create output root.
```bash
: "${ESTIMATOR_DB_PATH:?Set ESTIMATOR_DB_PATH to the estimator SQLite path}"
PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID before approval/output work}"
ACTOR="${ACTOR:?Set ACTOR to the requesting user identity}"
ACTOR_ROLE="${ACTOR_ROLE:?Set ACTOR_ROLE, e.g. lead_estimator, sales, pm}"
OUTPUT_ROOT="${ESTIMATOR_OUTPUT_ROOT:-/root/.openclaw/workspace/estimator-files/outputs}"
REQUIRE_APPROVAL="${ESTIMATOR_REQUIRE_LEAD_APPROVAL:-true}"
EXTERNAL_INTEGRATIONS="${ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS:-false}"
test -f "$ESTIMATOR_DB_PATH" || { echo "Estimator DB not found: $ESTIMATOR_DB_PATH" >&2; exit 1; }
mkdir -p "$OUTPUT_ROOT/$PROJECT_ID"
BASE_URL="${ESTIMATOR_API_BASE_URL:-http://localhost:3000}"
```

2. Load project readiness, pricing, exclusions, risks, and existing outputs.
```bash
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}" > /tmp/project.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/pricing" > /tmp/pricing.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/review-summary" > /tmp/review.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/exclusions" > /tmp/exclusions.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/risks" > /tmp/risks.json
jq -n '{project:input, pricing:input, review:input, exclusions:input, risks:input}' \
  /tmp/project.json /tmp/pricing.json /tmp/review.json /tmp/exclusions.json /tmp/risks.json > "/tmp/${PROJECT_ID}-package-data.json"
```
If the API is unavailable, read equivalent tables from `${ESTIMATOR_DB_PATH}` while preserving IDs and timestamps.

3. Enforce approval rules.
- If generating a final package and `${ESTIMATOR_REQUIRE_LEAD_APPROVAL}` is `true`, require `ACTOR_ROLE=lead_estimator`.
- Do not approve when review blockers exist, pricing has `blocked` lines, critical risks are open, or required exclusions are unreviewed.
- Sales, PM, or assistant roles may generate draft/internal review outputs only.
- Do not send files to external systems when `${ESTIMATOR_ENABLE_EXTERNAL_INTEGRATIONS}` is not `true`.

Approval API call:
```bash
curl -sS -X POST "$BASE_URL/api/estimator/projects/${PROJECT_ID}/approve" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg approver "$ACTOR" \
    --arg approver_role "$ACTOR_ROLE" \
    --arg approval_notes "${APPROVAL_NOTES:-Final pricing approved by lead estimator.}" \
    '{approver:$approver, approver_role:$approver_role, approval_notes:$approval_notes}')" | jq .
```

4. Generate local artifacts.
Always include a package version, generated timestamp, approval state, and source data summary.

Markdown package:
```bash
PACKAGE_VERSION="${PACKAGE_VERSION:-draft-$(date -u +%Y%m%dT%H%M%SZ)}"
MD_PATH="$OUTPUT_ROOT/$PROJECT_ID/estimate-${PACKAGE_VERSION}.md"
jq -r '
  "# Estimate Package\n\n" +
  "Project: " + (.project.project.project_name // .project.project_name // "Unknown") + "\n\n" +
  "## Pricing Totals\n\n```json\n" + (.pricing.totals // .pricing | tostring) + "\n```\n\n" +
  "## Exclusions and Clarifications\n\n```json\n" + (.exclusions | tostring) + "\n```\n\n" +
  "## Risk Review\n\n```json\n" + (.risks | tostring) + "\n```\n\n" +
  "## Lead Review\n\n```json\n" + (.review | tostring) + "\n```\n"
' "/tmp/${PROJECT_ID}-package-data.json" > "$MD_PATH"
echo "$MD_PATH"
```

Spreadsheet-friendly CSV exports:
```bash
LINE_CSV="$OUTPUT_ROOT/$PROJECT_ID/estimate-lines-${PACKAGE_VERSION}.csv"
RISK_CSV="$OUTPUT_ROOT/$PROJECT_ID/risks-${PACKAGE_VERSION}.csv"
jq -r '(.pricing.line_items // []) | (["description","quantity","unit","subtotal","total","pricing_status","confidence"]), (.[] | [.description,.quantity,.unit,.subtotal,.total,.pricing_status,.confidence]) | @csv' \
  "/tmp/${PROJECT_ID}-package-data.json" > "$LINE_CSV"
jq -r '(.risks.risks // .risks // []) | (["risk_category","description","severity","probability","pricing_impact","status"]), (.[] | [.risk_category,.description,.severity,.probability,.pricing_impact,.status]) | @csv' \
  "/tmp/${PROJECT_ID}-package-data.json" > "$RISK_CSV"
```

PDF generation should be attempted only if a local converter is installed; otherwise keep Markdown as the canonical printable artifact.
```bash
PDF_PATH="$OUTPUT_ROOT/$PROJECT_ID/estimate-${PACKAGE_VERSION}.pdf"
if command -v pandoc >/dev/null 2>&1; then
  pandoc "$MD_PATH" -o "$PDF_PATH"
elif command -v wkhtmltopdf >/dev/null 2>&1; then
  wkhtmltopdf "$MD_PATH" "$PDF_PATH"
else
  echo "PDF converter not installed; Markdown generated at $MD_PATH" >&2
fi
```

5. Register generated artifacts through the API when available.
```bash
curl -sS -X POST "$BASE_URL/api/estimator/projects/${PROJECT_ID}/outputs/generate" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg output_root "$OUTPUT_ROOT/$PROJECT_ID" \
    --arg package_version "$PACKAGE_VERSION" \
    --arg generated_by "$ACTOR" \
    '{output_root:$output_root, package_version:$package_version, generated_by:$generated_by, artifact_types:["markdown","spreadsheet","pdf"]}')" | jq .
```
If the endpoint is unavailable, record the local paths in the response and note that artifact metadata was not persisted.

6. Verify outputs exist.
```bash
find "$OUTPUT_ROOT/$PROJECT_ID" -maxdepth 1 -type f -name "*${PACKAGE_VERSION}*" -print
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/outputs" | jq .
```

## Output
Return:
- Approval result: approved, draft-only, or blocked.
- Approval record id and package version when final approval succeeds.
- Local artifact paths for Markdown, spreadsheet/CSV, PDF if generated, and internal review package.
- Remaining blockers if final approval or output generation is not allowed.
- A clear note that external integrations were not used unless explicitly enabled.

## Error Handling
- Missing `${ESTIMATOR_DB_PATH}` or database file: stop and tell the user storage is not configured.
- Missing output root permissions: create the directory if possible; otherwise report the permission issue.
- Non-lead final approval attempt: reject approval and offer draft/internal output instead.
- Review blockers present: do not approve; list blockers and required next steps.
- PDF converter missing: generate Markdown and CSV, then explain PDF generation requires `pandoc` or `wkhtmltopdf`.
- External integration requested while disabled: refuse external send/export and keep outputs local.
- API `401/403/404/429/5xx`: report the exact class of failure and preserve any locally generated artifacts.
