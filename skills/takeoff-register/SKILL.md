---
name: takeoff-register
version: 1.0.0
description: "Build estimator draft quantity records with source traceability, measurement method, confidence, and human confirmation status."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Takeoff Register

## Purpose
Create and maintain draft `takeoff_quantities` for estimator scope items. Each quantity must include unit, source document/page/snippet, measurement method, confidence, and human confirmation status.

Use this skill after `scope-breakdown` and `assumption-qa`, before pricing. Never treat draft takeoff values as confirmed unless a human explicitly confirms them.

## Input
The agent may receive:

- `project_id` for an existing estimate project.
- `scope_items`, `extracted_facts`, answered/open `assumptions`, and optional user-provided quantities.
- Requests to create placeholders, edit a quantity, or mark a quantity confirmed.
- Optional API base URL, for example `${ESTIMATOR_API_BASE:-http://localhost:3000}`.

## Process

1. Resolve defaults and validate tools.

```bash
: "${ESTIMATOR_DB_PATH:=/root/.openclaw/workspace/estimator.sqlite}"
: "${ESTIMATOR_API_BASE:=http://localhost:3000}"
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }
command -v sqlite3 >/dev/null || { echo "sqlite3 is required" >&2; exit 1; }
```

2. Create required tables and indexes if needed.

```bash
sqlite3 "${ESTIMATOR_DB_PATH}" <<'SQL'
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS takeoff_quantities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  scope_item_id TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  measurement_method TEXT NOT NULL,
  source_document_id TEXT,
  source_page TEXT,
  source_snippet TEXT,
  confidence REAL NOT NULL,
  confirmed INTEGER NOT NULL,
  confirmed_by TEXT,
  confirmed_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_takeoff_quantities_project ON takeoff_quantities(project_id);
CREATE INDEX IF NOT EXISTS idx_takeoff_quantities_confirmed ON takeoff_quantities(project_id,confirmed);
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
CREATE TABLE IF NOT EXISTS assumptions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  question TEXT NOT NULL,
  category TEXT NOT NULL,
  impact TEXT NOT NULL,
  owner_role TEXT,
  answer TEXT,
  answered_by TEXT,
  answered_at TEXT,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  source_fact_id TEXT,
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

3. Load scope, facts, assumptions, and existing takeoff records.

```bash
PROJECT_ID="proj_example" # replace from context
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, scope_category, description, inclusion_status, source_fact_id, confidence FROM scope_items WHERE project_id='${PROJECT_ID}' AND inclusion_status IN ('included','alternate','allowance') ORDER BY scope_category;" \
  | jq . > /tmp/takeoff-scope.json
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, document_id, fact_type, fact_key, fact_value, source_page, source_snippet, extraction_method, confidence FROM extracted_facts WHERE project_id='${PROJECT_ID}' AND review_status <> 'rejected';" \
  | jq . > /tmp/takeoff-facts.json
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, question, category, impact, status, priority, answer FROM assumptions WHERE project_id='${PROJECT_ID}' ORDER BY priority;" \
  | jq . > /tmp/takeoff-assumptions.json
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT * FROM takeoff_quantities WHERE project_id='${PROJECT_ID}';" \
  | jq . > /tmp/existing-takeoff.json
```

API example for UI/app state:

```bash
curl -s "${ESTIMATOR_API_BASE}/api/estimator/projects/${PROJECT_ID}/takeoff" \
  -H "Accept: application/json" | jq '.quantities // .'
```

4. Choose a measurement method and confidence for each quantity:

- `user_provided`: user explicitly gives a quantity/unit. Confidence `0.85-0.95`; set `confirmed=1` only if user explicitly confirms it.
- `extracted`: quantity appears directly in a document/spreadsheet with traceable snippet. Confidence generally follows source fact confidence.
- `measured`: agent or tool measured from scaled drawings. Use only when scale and measurement method are documented.
- `inferred`: calculated from project facts or typical repetition. Confidence `0.45-0.75`; requires notes.
- `placeholder`: used when quantity is needed for pricing structure but missing. Use quantity `0`, low confidence, and notes explaining the blocker.

5. Use practical default units by scope, but preserve source units when known:

- `siding`, `painting`, `waterproofing`: `SF` for area, `LF` for sealants/trim/flashings.
- `windows`: `EA` for count, `SF` for glazing area if specified.
- `roofing`: `SF` or `SQ`; include conversion notes if converting roofing squares.
- `decks_balconies`: `EA` for counts, `SF` for deck/coating area, `LF` for railing.
- `general_conditions`: `LS`, `DAY`, `WK`, or `MO` depending on source.

6. Build draft quantity JSONL. Every row must reference a `scope_item_id`; include source details when available.

```json
{"project_id":"proj_example","scope_item_id":"scope_abc123","quantity":12450,"unit":"SF","measurement_method":"extracted","source_document_id":"doc_123","source_page":"A2.1","source_snippet":"Fiber cement siding replacement: 12,450 SF","confidence":0.82,"confirmed":0,"notes":"Directly extracted from elevation schedule."}
{"project_id":"proj_example","scope_item_id":"scope_def456","quantity":0,"unit":"SF","measurement_method":"placeholder","source_document_id":null,"source_page":null,"source_snippet":null,"confidence":0.25,"confirmed":0,"notes":"Waterproofing area missing; open assumption required before pricing."}
```

7. Insert draft quantities. De-duplicate by project, scope item, unit, method, and source snippet unless replacing an existing unconfirmed placeholder with a better sourced quantity.

```bash
QUANTITIES_JSONL=/tmp/takeoff-quantities.jsonl
CREATED=0
SKIPPED=0
while read -r qty; do
  [ -n "$qty" ] || continue
  PROJECT=$(printf '%s' "$qty" | jq -r '.project_id')
  SCOPE_ITEM_ID=$(printf '%s' "$qty" | jq -r '.scope_item_id')
  UNIT=$(printf '%s' "$qty" | jq -r '.unit')
  METHOD=$(printf '%s' "$qty" | jq -r '.measurement_method')
  SNIPPET=$(printf '%s' "$qty" | jq -r '.source_snippet // empty')
  EXISTS=$(sqlite3 "${ESTIMATOR_DB_PATH}" "SELECT COUNT(*) FROM takeoff_quantities WHERE project_id=$(printf '%s' "$PROJECT" | jq -Rs .) AND scope_item_id=$(printf '%s' "$SCOPE_ITEM_ID" | jq -Rs .) AND unit=$(printf '%s' "$UNIT" | jq -Rs .) AND measurement_method=$(printf '%s' "$METHOD" | jq -Rs .) AND COALESCE(source_snippet,'')=$(printf '%s' "$SNIPPET" | jq -Rs .);")
  if [ "$EXISTS" != "0" ]; then SKIPPED=$((SKIPPED+1)); continue; fi
  QTY_ID="qty_$(openssl rand -hex 8)"
  NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO takeoff_quantities (id, project_id, scope_item_id, quantity, unit, measurement_method, source_document_id, source_page, source_snippet, confidence, confirmed, confirmed_by, confirmed_at, notes, created_at)
VALUES (
  '$QTY_ID',
  $(printf '%s' "$PROJECT" | jq -Rs .),
  $(printf '%s' "$SCOPE_ITEM_ID" | jq -Rs .),
  $(printf '%s' "$qty" | jq -r '.quantity'),
  $(printf '%s' "$UNIT" | jq -Rs .),
  $(printf '%s' "$METHOD" | jq -Rs .),
  NULLIF($(printf '%s' "$qty" | jq -r '.source_document_id // empty' | jq -Rs .), ''),
  NULLIF($(printf '%s' "$qty" | jq -r '.source_page // empty' | jq -Rs .), ''),
  NULLIF($(printf '%s' "$SNIPPET" | head -c 1000 | jq -Rs .), ''),
  $(printf '%s' "$qty" | jq -r '.confidence // 0.5'),
  $(printf '%s' "$qty" | jq -r '.confirmed // 0'),
  NULLIF($(printf '%s' "$qty" | jq -r '.confirmed_by // empty' | jq -Rs .), ''),
  NULLIF($(printf '%s' "$qty" | jq -r '.confirmed_at // empty' | jq -Rs .), ''),
  NULLIF($(printf '%s' "$qty" | jq -r '.notes // empty' | jq -Rs .), ''),
  '$NOW'
);
SQL
  CREATED=$((CREATED+1))
done < "$QUANTITIES_JSONL"
echo "created=$CREATED skipped=$SKIPPED"
```

8. Edit or confirm a quantity when the user gives a correction. Confirmation must include who confirmed it.

```bash
QUANTITY_ID="qty_example"
CONFIRMED_BY="lead_estimator"
NEW_QUANTITY="12450"
NEW_UNIT="SF"
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
UPDATE takeoff_quantities
SET quantity=${NEW_QUANTITY}, unit=$(printf '%s' "$NEW_UNIT" | jq -Rs .), confirmed=1, confirmed_by=$(printf '%s' "$CONFIRMED_BY" | jq -Rs .), confirmed_at='$NOW', confidence=MAX(confidence,0.9)
WHERE id='$QUANTITY_ID' AND project_id='$PROJECT_ID';
SQL

curl -s -X PATCH "${ESTIMATOR_API_BASE}/api/estimator/projects/${PROJECT_ID}/takeoff/${QUANTITY_ID}" \
  -H "Content-Type: application/json" \
  -d "$(jq -n --argjson quantity "$NEW_QUANTITY" --arg unit "$NEW_UNIT" --arg confirmed_by "$CONFIRMED_BY" '{quantity:$quantity, unit:$unit, confirmed:true, confirmed_by:$confirmed_by}')" \
  | jq '.quantity // .'
```

9. Record an activity event and verify confirmation status.

```bash
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
UNCONFIRMED=$(sqlite3 "${ESTIMATOR_DB_PATH}" "SELECT COUNT(*) FROM takeoff_quantities WHERE project_id='${PROJECT_ID}' AND confirmed=0;")
EVENT_ID="evt_$(openssl rand -hex 8)"
sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO activity_events (id, project_id, event_type, actor, summary, payload_json, created_at)
VALUES ('$EVENT_ID', '$PROJECT_ID', 'takeoff_register', 'agent', 'Updated takeoff register; ${UNCONFIRMED} unconfirmed quantities remain', json_object('unconfirmed_quantities', ${UNCONFIRMED}), '$NOW');
SQL

sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT si.scope_category, tq.unit, tq.measurement_method, tq.confirmed, COUNT(*) AS count, ROUND(AVG(tq.confidence),2) AS avg_confidence FROM takeoff_quantities tq JOIN scope_items si ON si.id=tq.scope_item_id WHERE tq.project_id='${PROJECT_ID}' GROUP BY si.scope_category, tq.unit, tq.measurement_method, tq.confirmed ORDER BY si.scope_category, tq.confirmed;" \
  | jq .
```

## Output
Return a takeoff register summary:

- Draft quantities created, skipped as duplicates, edited, or confirmed.
- Unconfirmed quantities by scope category and unit.
- Placeholder or inferred quantities that block reliable pricing.
- Source traceability highlights for low-confidence or critical quantities.

Be explicit that unconfirmed quantities remain draft and require human review before final pricing approval.

## Error Handling

- If `project_id` is missing, ask which estimate project to process.
- If no scope items exist, stop and recommend running `scope-breakdown` first.
- If critical/high open assumptions affect quantities, create placeholders or defer affected rows; do not invent firm quantities.
- If quantity units conflict, preserve original unit in notes and ask for confirmation before conversion.
- If API calls fail, continue with SQLite and mention API sync failure only if the user needs the UI updated immediately.
