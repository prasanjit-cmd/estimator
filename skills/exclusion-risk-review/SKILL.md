---
name: exclusion-risk-review
version: 1.0.0
description: "Generate estimator exclusions, clarifications, risk items, confidence impacts, and a lead-estimator review checklist from priced scope, assumptions, and takeoff evidence."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Exclusion and Risk Review

## Purpose
Review a draft priced estimate before approval. Use this skill to generate client-facing exclusions and clarifications, internal risk items, confidence impacts, and the lead-estimator checklist needed before final pricing approval.

## Input
The agent receives one or more of:
- `project_id` for an estimate project.
- Current pricing totals and warnings from the pricing-engine skill.
- Scope items, assumptions, extracted facts, takeoff quantities, estimate line items, and any user-provided review instructions.

Required environment:
- `${ESTIMATOR_DB_PATH}`: local SQLite database path or API storage backing path.

## Process

1. Validate environment and project id.
```bash
: "${ESTIMATOR_DB_PATH:?Set ESTIMATOR_DB_PATH to the estimator SQLite path}"
PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID before running exclusion/risk review}"
test -f "$ESTIMATOR_DB_PATH" || { echo "Estimator DB not found: $ESTIMATOR_DB_PATH" >&2; exit 1; }
BASE_URL="${ESTIMATOR_API_BASE_URL:-http://localhost:3000}"
```

2. Gather review inputs from the estimator API.
```bash
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}" > /tmp/project.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/scope-items" > /tmp/scope.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/assumptions" > /tmp/assumptions.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/takeoff" > /tmp/takeoff.json
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/pricing" > /tmp/pricing.json
jq -n '{project:input, scope:input, assumptions:input, takeoff:input, pricing:input}' \
  /tmp/project.json /tmp/scope.json /tmp/assumptions.json /tmp/takeoff.json /tmp/pricing.json
```
If the API is unavailable, read equivalent rows from `${ESTIMATOR_DB_PATH}` and keep source IDs for every generated item.

3. Generate client-facing exclusions and clarifications.
Create clear statements for:
- Scope items marked `excluded`.
- Alternates or allowances that should not be assumed included.
- Open high/critical assumptions affecting price, quantity, or schedule.
- Missing destructive investigation, hidden damage, rot, waterproofing failures, code upgrades, permit fees, utility conflicts, tenant coordination, hazardous materials, after-hours work, weather delays, access limitations, and owner-supplied materials when not explicitly included.
- Low-confidence or unconfirmed takeoff quantities that materially affect totals.

Use this JSON shape for each exclusion:
```json
{
  "project_id": "PROJECT_ID",
  "scope_category": "siding",
  "statement": "Replacement of concealed sheathing, framing, or rot-damaged substrate is excluded unless specifically noted in the included scope.",
  "client_facing": 1,
  "source_type": "assumption",
  "source_id": "assumption-or-scope-id",
  "review_status": "draft"
}
```

4. Generate internal risk items.
Score each risk with:
- `severity`: `low`, `medium`, `high`, or `critical`.
- `probability`: `low`, `medium`, or `high`.
- `confidence_impact`: decimal reduction to estimate confidence, typically `0.02` to `0.20`.
- `owner_role`: `sales`, `pm`, or `lead_estimator`.

Risk categories should include at least: quantity uncertainty, cost-library staleness, open assumptions, hidden conditions, access/logistics, weather/seasonality, scope gap, subcontractor/vendor quote dependency, schedule/phasing, and approval blocker.

5. Calculate confidence impact.
- Start from pricing confidence and quantity confidence.
- Reduce confidence for each high/critical open risk.
- Never raise confidence based only on absence of data.
- Mark approval readiness as blocked when any critical open assumption, blocked pricing line, missing cost library, or unconfirmed major quantity remains.

6. Save generated exclusions and risks if a persistence path is available. Prefer API endpoints when implemented; otherwise write rows to the local database using the existing schema.
Example API-style upsert payload:
```bash
curl -sS -X POST "$BASE_URL/api/estimator/projects/${PROJECT_ID}/review-summary" \
  -H "Content-Type: application/json" \
  -d @review-payload.json | jq .
```
If no write endpoint exists, return the generated JSON to the caller and state that it still needs persistence.

7. Fetch the review summary for verification.
```bash
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/review-summary" \
  | jq '{checklist, blockers, summary}'
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/exclusions" | jq .
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/risks" | jq .
```

8. Build the lead-estimator checklist.
Include checkboxes for:
- All major quantities confirmed or intentionally waived.
- Cost-library version current or stale costs accepted.
- Blocked pricing lines resolved.
- Overrides include reasons.
- Open assumptions answered, waived, or converted to exclusions.
- Exclusions and clarifications reviewed for client wording.
- High/critical risks acknowledged with mitigation.
- Totals and ranges reviewed against project type and location.

## Output
Return:
- Client-facing exclusions and clarifications grouped by scope category.
- Internal risk register grouped by severity.
- Approval blockers and confidence impacts.
- Lead-estimator review checklist with pass/block status.
- Any items that need user, PM, sales, or lead-estimator follow-up.

## Error Handling
- Missing `${ESTIMATOR_DB_PATH}` or database file: stop and tell the user storage is not configured.
- Missing project: report the project id was not found.
- Missing pricing: ask to run pricing-engine first; do not produce approval-ready review.
- Missing assumptions or takeoff data: generate only draft risks and label confidence as low.
- API write endpoint unavailable: return generated JSON and explain it was not persisted.
- Conflicting scope data: flag the conflict as a high-severity risk instead of choosing silently.
