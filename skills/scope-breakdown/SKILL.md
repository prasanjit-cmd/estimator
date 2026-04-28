---
name: scope-breakdown
version: 1.0.0
description: "Classify estimator project facts into exterior renovation scope categories and create scope items, alternates, allowances, and likely exclusions."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Scope Breakdown

## Purpose
Classify extracted project facts into exterior renovation scope categories and create draft `scope_items` records for included work, alternates, allowances, and likely exclusions.

Use this skill after `document-extraction` has produced `extracted_facts`, or when a user adds scope notes that need to become traceable estimator scope rows. Keep all generated rows in `draft` review status until a human reviews them.

## Input
The agent may receive:

- `project_id` for an existing estimate project.
- Extracted facts from `extracted_facts`, especially `scope`, `specification`, `quantity`, `alternate`, `exclusion`, and `brief` records.
- User instructions about included work, alternates, allowances, or known exclusions.
- Optional API base URL if the estimator app is running, for example `${ESTIMATOR_API_BASE:-http://localhost:3000}`.

Allowed scope categories are: `siding`, `windows`, `roofing`, `decks_balconies`, `waterproofing`, `painting`, and `general_conditions`.

## Process

1. Resolve defaults and validate tools.

```bash
: "${ESTIMATOR_DB_PATH:=/root/.openclaw/workspace/estimator.sqlite}"
: "${ESTIMATOR_API_BASE:=http://localhost:3000}"
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }
command -v sqlite3 >/dev/null || { echo "sqlite3 is required" >&2; exit 1; }
mkdir -p "$(dirname "${ESTIMATOR_DB_PATH}")"
```

2. Create required tables and indexes if they do not already exist.

```bash
sqlite3 "${ESTIMATOR_DB_PATH}" <<'SQL'
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS scope_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  scope_category TEXT NOT NULL,
  description TEXT NOT NULL,
  inclusion_status TEXT NOT NULL,
  source_fact_id TEXT,
  confidence REAL NOT NULL,
  review_status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scope_items_project ON scope_items(project_id);
CREATE INDEX IF NOT EXISTS idx_scope_items_category ON scope_items(scope_category);
CREATE TABLE IF NOT EXISTS extracted_facts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  document_id TEXT,
  fact_type TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  fact_value TEXT NOT NULL,
  source_page TEXT,
  source_snippet TEXT,
  extraction_method TEXT NOT NULL,
  confidence REAL NOT NULL,
  review_status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  event_type TEXT NOT NULL,
  actor TEXT,
  summary TEXT NOT NULL,
  payload_json TEXT,
  created_at TEXT NOT NULL
);
SQL
```

3. Load project facts with source traceability.

```bash
PROJECT_ID="proj_example" # replace from context
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, fact_type, fact_key, fact_value, source_page, source_snippet, confidence FROM extracted_facts WHERE project_id='${PROJECT_ID}' AND review_status <> 'rejected' ORDER BY created_at;" \
  | jq . > /tmp/estimator-facts.json
```

If an HTTP API is available, use it only for read verification or app-level refresh; local SQLite remains the source of truth for this prototype:

```bash
curl -s "${ESTIMATOR_API_BASE}/api/estimator/projects/${PROJECT_ID}/facts" \
  -H "Accept: application/json" | jq '.facts // .'
```

4. Classify facts conservatively. Do not invent work. Map obvious keywords to categories:

- `siding`: siding, cladding, trim, WRB, rainscreen, sheathing repair.
- `windows`: windows, storefront, glazing, doors only when tied to exterior envelope/window scope.
- `roofing`: roof, membrane, shingles, flashing, gutters, downspouts.
- `decks_balconies`: decks, balconies, railings, stairs, landings, guards.
- `waterproofing`: sealant, caulking, coatings, below-grade waterproofing, traffic coating.
- `painting`: paint, stain, finish, coating not otherwise waterproofing.
- `general_conditions`: mobilization, access, scaffolding, lifts, protection, permits, phasing, occupied-unit coordination.

Set `inclusion_status` by language:

- `included`: explicit scope of work, base bid, required repair/replacement.
- `alternate`: alternate, add alternate, deduct alternate, option, unit price option.
- `allowance`: allowance, placeholder budget, unknown extent, TBD quantity.
- `excluded`: explicit exclusions, by others, owner-provided, not in contract, hazardous materials unless included.

5. Build a draft scope JSONL file. Prefer one scope item per discrete trade/action/source. Carry `source_fact_id` and inherited confidence. Use lower confidence (`0.35-0.55`) for likely exclusions inferred from missing data, and clearly label them as likely exclusions.

```json
{"project_id":"proj_example","scope_category":"siding","description":"Replace damaged fiber-cement siding at elevations noted in drawings","inclusion_status":"included","source_fact_id":"fact_abc123","confidence":0.78}
{"project_id":"proj_example","scope_category":"general_conditions","description":"Allowance for lift/scaffold access where exterior elevations are not fully dimensioned","inclusion_status":"allowance","source_fact_id":"fact_def456","confidence":0.52}
{"project_id":"proj_example","scope_category":"waterproofing","description":"Likely exclusion: concealed rot or substrate replacement beyond visibly documented repair areas","inclusion_status":"excluded","source_fact_id":null,"confidence":0.40}
```

6. Insert draft scope items. De-duplicate by project, category, inclusion status, and normalized description before inserting.

```bash
SCOPE_JSONL=/tmp/scope-items.jsonl
while read -r item; do
  [ -n "$item" ] || continue
  ITEM_ID="scope_$(openssl rand -hex 8)"
  NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  PROJECT=$(printf '%s' "$item" | jq -r '.project_id')
  CATEGORY=$(printf '%s' "$item" | jq -r '.scope_category')
  STATUS=$(printf '%s' "$item" | jq -r '.inclusion_status')
  DESC=$(printf '%s' "$item" | jq -r '.description')
  EXISTS=$(sqlite3 "${ESTIMATOR_DB_PATH}" "SELECT COUNT(*) FROM scope_items WHERE project_id=$(printf '%s' "$PROJECT" | jq -Rs .) AND scope_category=$(printf '%s' "$CATEGORY" | jq -Rs .) AND inclusion_status=$(printf '%s' "$STATUS" | jq -Rs .) AND lower(description)=lower($(printf '%s' "$DESC" | jq -Rs .));")
  [ "$EXISTS" = "0" ] || continue
  sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO scope_items (id, project_id, scope_category, description, inclusion_status, source_fact_id, confidence, review_status, created_at, updated_at)
VALUES (
  '$ITEM_ID',
  $(printf '%s' "$PROJECT" | jq -Rs .),
  $(printf '%s' "$CATEGORY" | jq -Rs .),
  $(printf '%s' "$DESC" | jq -Rs .),
  $(printf '%s' "$STATUS" | jq -Rs .),
  NULLIF($(printf '%s' "$item" | jq -r '.source_fact_id // empty' | jq -Rs .), ''),
  $(printf '%s' "$item" | jq -r '.confidence // 0.5'),
  'draft', '$NOW', '$NOW'
);
SQL
done < "$SCOPE_JSONL"
```

7. Record an activity event.

```bash
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
COUNT=$(sqlite3 "${ESTIMATOR_DB_PATH}" "SELECT COUNT(*) FROM scope_items WHERE project_id='${PROJECT_ID}' AND review_status='draft';")
EVENT_ID="evt_$(openssl rand -hex 8)"
sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO activity_events (id, project_id, event_type, actor, summary, payload_json, created_at)
VALUES ('$EVENT_ID', '$PROJECT_ID', 'scope_breakdown', 'agent', 'Generated draft scope breakdown with ${COUNT} draft rows', json_object('draft_scope_items', ${COUNT}), '$NOW');
SQL
```

8. Verify the resulting scope breakdown.

```bash
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT scope_category, inclusion_status, COUNT(*) AS count, ROUND(AVG(confidence),2) AS avg_confidence FROM scope_items WHERE project_id='${PROJECT_ID}' GROUP BY scope_category, inclusion_status ORDER BY scope_category, inclusion_status;" \
  | jq .

curl -s "${ESTIMATOR_API_BASE}/api/estimator/projects/${PROJECT_ID}/scope-items" \
  -H "Accept: application/json" | jq '.scope_items // .'
```

## Output
Return a concise scope summary:

- Number of draft scope items created and skipped as duplicates.
- Breakdown by scope category and inclusion status.
- Low-confidence items requiring human review.
- Likely exclusions and allowances that should be confirmed before pricing.

Do not claim scope is approved. Say it is a draft scope breakdown awaiting estimator review.

## Error Handling

- If `${ESTIMATOR_DB_PATH}` is missing or SQLite cannot open it, create parent directories and retry once; if it still fails, report the database path and blocker.
- If `project_id` is missing, ask one concise question for the project to process.
- If there are no extracted facts, say scope cannot be grounded yet and recommend running document extraction or adding a brief.
- If facts are ambiguous, create an allowance or open assumption rather than inventing a firm included scope item.
- If `curl` cannot reach the API, continue with SQLite and mention that the app API was unavailable only if the user needs dashboard refresh.
