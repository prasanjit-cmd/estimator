---
name: assumption-qa
version: 1.0.0
description: "Generate targeted estimator missing-assumption questions and track answers, owners, impact, priority, and resolution status."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Assumption QA

## Purpose
Generate targeted, non-generic missing-assumption questions for an exterior renovation estimate and maintain their answers, owners, impact, priority, and status in the `assumptions` table.

Use this skill after `scope-breakdown`, before takeoff/pricing, and whenever the user answers an assumption question. The goal is to surface blockers and uncertainty early without overwhelming the estimator with obvious questions.

## Input
The agent may receive:

- `project_id` for an existing estimate project.
- Draft `scope_items`, `extracted_facts`, existing `assumptions`, and optional user answers.
- User role or intended owner: `sales`, `pm`, or `lead_estimator`.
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
CREATE INDEX IF NOT EXISTS idx_assumptions_project_status ON assumptions(project_id,status);
CREATE INDEX IF NOT EXISTS idx_assumptions_priority ON assumptions(priority);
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

3. Load current project context.

```bash
PROJECT_ID="proj_example" # replace from context
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, scope_category, description, inclusion_status, source_fact_id, confidence FROM scope_items WHERE project_id='${PROJECT_ID}' ORDER BY scope_category, inclusion_status;" \
  | jq . > /tmp/scope-items.json
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, fact_type, fact_key, fact_value, source_page, source_snippet, confidence FROM extracted_facts WHERE project_id='${PROJECT_ID}' AND review_status <> 'rejected';" \
  | jq . > /tmp/facts.json
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, question, category, impact, owner_role, status, priority, source_fact_id FROM assumptions WHERE project_id='${PROJECT_ID}' ORDER BY priority DESC, created_at;" \
  | jq . > /tmp/existing-assumptions.json
```

API example for dashboard/app synchronization:

```bash
curl -s "${ESTIMATOR_API_BASE}/api/estimator/projects/${PROJECT_ID}/assumptions" \
  -H "Accept: application/json" | jq '.assumptions // .'
```

4. Generate questions only for real estimate uncertainty. Focus on missing assumptions that affect price, quantity, exclusions, or confidence:

- Scope definition: repair vs replace, included elevations/buildings, alternates vs base bid.
- Quantities: missing dimensions, counts, unit mix, sheet scale, typical vs non-typical conditions.
- Substrate/hidden conditions: rot, sheathing, framing, waterproofing substrate, destructive testing.
- Access and logistics: scaffolding/lifts, occupied units, balconies, parking, working hours, phasing.
- Materials/specs: manufacturer, product line, color/finish, warranty, code/fire rating.
- Exclusions/allowances: hazardous materials, permits, engineering, owner-provided items, contingencies.
- Review readiness: low-confidence facts, OCR-only facts, conflicting document statements.

Avoid broad questions like "Any other concerns?" unless there is no project-specific context.

5. Set fields consistently:

- `category`: one of the scope categories or `quantity`, `pricing`, `risk`, `review`, `general_conditions`.
- `impact`: `pricing`, `quantity`, `exclusion`, `confidence`, or a short combination such as `quantity/pricing`.
- `owner_role`: `sales` for client/RFP clarifications, `pm` for logistics/access/phasing, `lead_estimator` for pricing/review judgments.
- `priority`: `critical` if pricing is blocked, `high` if range/confidence materially changes, `medium` for useful clarifications, `low` for non-blocking detail.
- `status`: `open` for new questions, `answered` after a user answer, `waived` only when explicitly waived.

6. Write proposed questions to JSONL, then insert new open assumptions. De-duplicate by normalized question within the same project.

```json
{"project_id":"proj_example","question":"Which buildings/elevations are included in the siding replacement scope versus repair-only areas?","category":"siding","impact":"quantity/pricing","owner_role":"sales","priority":"critical","source_fact_id":"fact_abc123"}
{"project_id":"proj_example","question":"Should balcony waterproofing include substrate repair, or should concealed rot/framing repairs be excluded/allowance-only?","category":"decks_balconies","impact":"exclusion/pricing","owner_role":"lead_estimator","priority":"high","source_fact_id":null}
```

```bash
QUESTIONS_JSONL=/tmp/assumption-questions.jsonl
CREATED=0
SKIPPED=0
while read -r q; do
  [ -n "$q" ] || continue
  QUESTION=$(printf '%s' "$q" | jq -r '.question')
  PROJECT=$(printf '%s' "$q" | jq -r '.project_id')
  EXISTS=$(sqlite3 "${ESTIMATOR_DB_PATH}" "SELECT COUNT(*) FROM assumptions WHERE project_id=$(printf '%s' "$PROJECT" | jq -Rs .) AND lower(question)=lower($(printf '%s' "$QUESTION" | jq -Rs .));")
  if [ "$EXISTS" != "0" ]; then SKIPPED=$((SKIPPED+1)); continue; fi
  ASSUMPTION_ID="assump_$(openssl rand -hex 8)"
  NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO assumptions (id, project_id, question, category, impact, owner_role, answer, answered_by, answered_at, status, priority, source_fact_id, created_at)
VALUES (
  '$ASSUMPTION_ID',
  $(printf '%s' "$PROJECT" | jq -Rs .),
  $(printf '%s' "$QUESTION" | jq -Rs .),
  $(printf '%s' "$q" | jq -r '.category' | jq -Rs .),
  $(printf '%s' "$q" | jq -r '.impact' | jq -Rs .),
  NULLIF($(printf '%s' "$q" | jq -r '.owner_role // empty' | jq -Rs .), ''),
  NULL, NULL, NULL, 'open',
  $(printf '%s' "$q" | jq -r '.priority' | jq -Rs .),
  NULLIF($(printf '%s' "$q" | jq -r '.source_fact_id // empty' | jq -Rs .), ''),
  '$NOW'
);
SQL
  CREATED=$((CREATED+1))
done < "$QUESTIONS_JSONL"
echo "created=$CREATED skipped=$SKIPPED"
```

7. When the user answers a question, update the assumption and preserve audit fields. Also use the application endpoint if available so downstream UI can refresh affected items.

```bash
ASSUMPTION_ID="assump_example"
ANSWER="Owner confirms base bid includes Buildings 1-4 only; Buildings 5-8 are alternate."
ANSWERED_BY="requester"
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
UPDATE assumptions
SET answer=$(printf '%s' "$ANSWER" | jq -Rs .), answered_by=$(printf '%s' "$ANSWERED_BY" | jq -Rs .), answered_at='$NOW', status='answered'
WHERE id='$ASSUMPTION_ID' AND project_id='$PROJECT_ID';
SQL

curl -s -X POST "${ESTIMATOR_API_BASE}/api/estimator/projects/${PROJECT_ID}/assumptions/${ASSUMPTION_ID}/answer" \
  -H "Content-Type: application/json" \
  -d "$(jq -n --arg answer "$ANSWER" --arg answered_by "$ANSWERED_BY" '{answer:$answer, answered_by:$answered_by}')" \
  | jq '.assumption // .'
```

8. Record an activity event and verify open blockers.

```bash
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
OPEN_CRITICAL=$(sqlite3 "${ESTIMATOR_DB_PATH}" "SELECT COUNT(*) FROM assumptions WHERE project_id='${PROJECT_ID}' AND status='open' AND priority IN ('critical','high');")
EVENT_ID="evt_$(openssl rand -hex 8)"
sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO activity_events (id, project_id, event_type, actor, summary, payload_json, created_at)
VALUES ('$EVENT_ID', '$PROJECT_ID', 'assumption_qa', 'agent', 'Updated assumptions; ${OPEN_CRITICAL} high/critical open questions remain', json_object('open_high_critical', ${OPEN_CRITICAL}), '$NOW');
SQL

sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT priority, owner_role, status, COUNT(*) AS count FROM assumptions WHERE project_id='${PROJECT_ID}' GROUP BY priority, owner_role, status ORDER BY priority, owner_role;" \
  | jq .
```

## Output
Return a prioritized assumption list grouped by owner role:

- Critical/high open questions first, with impact and source if available.
- Newly created vs already existing questions.
- Any answers recorded and downstream areas affected.
- Whether pricing/takeoff should proceed, proceed with allowances, or wait for answers.

Keep the list targeted; if there are many low-priority questions, summarize them instead of flooding the user.

## Error Handling

- If `project_id` is missing, ask which estimate project to review.
- If no scope items exist, recommend running `scope-breakdown` first; you may still generate questions from extracted facts if they are sufficient.
- If no facts or scope items exist, do not fabricate assumptions; ask for documents or a project brief.
- If an answer is ambiguous, save the literal answer only if the user clearly intended it, and create a follow-up question for the ambiguity.
- If the API call fails, continue with SQLite and mention API sync failure only when the UI needs to reflect the update immediately.
