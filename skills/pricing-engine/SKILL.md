---
name: pricing-engine
version: 1.0.0
description: "Match confirmed takeoff quantities to current local cost-library items and calculate estimate materials, labor, equipment, waste, markup, contingency, totals, and confidence ranges."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH, ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS, ESTIMATOR_DEFAULT_MARKUP_PCT]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Pricing Engine

## Purpose
Price an exterior renovation estimate after takeoff quantities and a cost library exist. Use this skill to map each takeoff quantity to a cost-library item, calculate line-item costs, detect stale or missing cost data, and return project pricing totals with low/high confidence ranges.

## Input
The agent receives one or more of:
- `project_id` for an estimate project.
- Optional pricing overrides: cost item mapping, markup percent, contingency percent, manual unit costs, or override reason.
- Context from upstream skills: confirmed/unconfirmed takeoff quantities, scope items, assumptions, and imported cost-library version.

Required environment:
- `${ESTIMATOR_DB_PATH}`: local SQLite database path or API storage backing path.
- `${ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS}`: maximum age before cost library data is stale, default `90`.
- `${ESTIMATOR_DEFAULT_MARKUP_PCT}`: fallback markup decimal, default `0.15`.

## Process

1. Validate required inputs and environment.
```bash
: "${ESTIMATOR_DB_PATH:?Set ESTIMATOR_DB_PATH to the estimator SQLite path}"
MAX_AGE_DAYS="${ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS:-90}"
DEFAULT_MARKUP="${ESTIMATOR_DEFAULT_MARKUP_PCT:-0.15}"
PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID before running pricing}"
test -f "$ESTIMATOR_DB_PATH" || { echo "Estimator DB not found: $ESTIMATOR_DB_PATH" >&2; exit 1; }
```

2. Load the project pricing view and existing warnings if an API server is available.
```bash
BASE_URL="${ESTIMATOR_API_BASE_URL:-http://localhost:3000}"
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/pricing" | jq .
```
If the API is unavailable, inspect the same records directly from `${ESTIMATOR_DB_PATH}` using available local tools and preserve the same field names: `takeoff_quantities`, `scope_items`, `cost_library_versions`, `cost_items`, and `estimate_line_items`.

3. Select the current valid cost library.
- Prefer the newest `cost_library_versions` row where `validation_status = 'valid'`.
- Treat the library as stale when `effective_date` or `imported_at` is older than `${ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS}` days.
- If no valid library exists, block pricing and report that cost-library import is required.

4. Match each takeoff quantity to a cost item.
- Match first by explicit override or existing `cost_item_id`.
- Otherwise match by compatible `scope_category`, normalized unit, and description similarity.
- Units must be compatible; do not silently convert ambiguous units.
- If multiple cost items match, choose the highest-confidence match and flag the alternatives for lead review.
- If no match exists, create or mark a blocked line with `pricing_status = blocked` and explain the missing cost item.

5. Calculate each priced line item.
Use these formulas unless the cost library or lead-estimator override states otherwise:
- `priced_quantity = takeoff_quantity.quantity`
- `material_base = priced_quantity * material_unit_cost`
- `labor_cost = priced_quantity * labor_unit_cost`
- `equipment_cost = priced_quantity * equipment_unit_cost`
- `waste_cost = material_base * waste_factor`
- `material_cost = material_base + waste_cost`
- `subtotal = material_cost + labor_cost + equipment_cost`
- `markup_pct = cost_item.default_markup_pct || ${ESTIMATOR_DEFAULT_MARKUP_PCT}`
- `contingency_pct = confidence-derived contingency`:
  - `0.03` when line confidence >= `0.85`
  - `0.07` when confidence >= `0.65`
  - `0.12` when confidence < `0.65`
- `total = subtotal * (1 + markup_pct + contingency_pct)`
- Range factor by confidence:
  - `±5%` when confidence >= `0.85`
  - `±12%` when confidence >= `0.65`
  - `±25%` when confidence < `0.65`

6. Save or update line items through the pricing API when available.
```bash
curl -sS -X PATCH "$BASE_URL/api/estimator/projects/${PROJECT_ID}/pricing/${LINE_ITEM_ID}" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg cost_item_id "$COST_ITEM_ID" \
    --arg override_reason "${OVERRIDE_REASON:-}" \
    --argjson markup_pct "${MARKUP_PCT:-$DEFAULT_MARKUP}" \
    --argjson contingency_pct "${CONTINGENCY_PCT:-0.07}" \
    '{cost_item_id:$cost_item_id, markup_pct:$markup_pct, contingency_pct:$contingency_pct, override_reason:$override_reason}')" | jq .
```
When creating new rows directly, include `project_id`, `scope_item_id`, `takeoff_quantity_id`, `cost_item_id`, costs, totals, ranges, `pricing_status`, `confidence`, `created_at`, and `updated_at`.

7. Re-read totals and warnings.
```bash
curl -sS "$BASE_URL/api/estimator/projects/${PROJECT_ID}/pricing" \
  | jq '{totals, warnings, blocked: [.line_items[]? | select(.pricing_status=="blocked") | {id, description, reason:.override_reason}]}'
```

8. Record an activity event if pricing changed: include project id, actor, total, low/high range, stale library warning, blocked line count, and override count.

## Output
Return a concise pricing summary:
- Total, low range, high range.
- Breakdown by scope category and by material/labor/equipment/waste/markup/contingency.
- Number of priced, blocked, overridden, stale-cost, and low-confidence lines.
- Specific blockers that prevent approval.
- A reminder that final pricing still requires lead-estimator review/approval.

## Error Handling
- Missing `${ESTIMATOR_DB_PATH}` or database file: stop and tell the user storage is not configured.
- No valid cost library: do not invent prices; request a cost-library import.
- Stale cost library: continue only as draft pricing and flag the age clearly.
- Missing or ambiguous unit conversion: block the affected line and ask for lead review.
- Override without reason: reject the override and request an override reason.
- API `401/403`: report that local estimator API access is unauthorized.
- API `404`: report the project or line item was not found.
- API `429/5xx`: retry once after a short wait, then return a draft-safe failure summary.
