---
name: project-intake
version: 1.0.0
description: "Create estimate projects, capture project metadata, pasted briefs, uploaded file references, and user role context for local estimator workflows."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH, ESTIMATOR_FILE_ROOT, ESTIMATOR_MAX_UPLOAD_MB]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Project Intake

## Purpose
Create or update an estimator project record, store pasted project briefs, register uploaded local file references, and capture the user's role context before downstream extraction, scope, takeoff, pricing, and approval work begins.

Use this skill at the start of every estimate workflow or whenever the user provides additional intake metadata, a pasted brief, or file paths for an existing estimate project.

## Input
The agent may receive:

- Project metadata: project name, client, property/community, location, building count, unit count, story count, renovation type.
- User context: requester name, role (`sales`, `pm`, `lead_estimator`, `admin`, or `other`), lead estimator, permissions/approval intent.
- Pasted brief text, email/RFP text, or notes.
- Uploaded/local file references, each with original file name and local path under `${ESTIMATOR_FILE_ROOT}` or a path supplied by the runtime.
- Optional existing `project_id` when updating a draft.

## Process

1. Resolve defaults and validate environment.

```bash
: "${ESTIMATOR_DB_PATH:=/root/.openclaw/workspace/estimator.sqlite}"
: "${ESTIMATOR_FILE_ROOT:=/root/.openclaw/workspace/estimator-files}"
: "${ESTIMATOR_MAX_UPLOAD_MB:=100}"
mkdir -p "${ESTIMATOR_FILE_ROOT}/projects" "$(dirname "${ESTIMATOR_DB_PATH}")"
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }
```

2. Create the required SQLite tables if they do not exist. Prefer SQLite for local-first storage; use an HTTP endpoint only if the surrounding application has exposed one.

```bash
sqlite3 "${ESTIMATOR_DB_PATH}" <<'SQL'
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS estimate_projects (
  id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  client_name TEXT,
  property_name TEXT,
  location TEXT,
  building_count INTEGER,
  unit_count INTEGER,
  story_count INTEGER,
  renovation_type TEXT,
  status TEXT NOT NULL,
  created_by TEXT,
  lead_estimator TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_estimate_projects_status ON estimate_projects(status);
CREATE INDEX IF NOT EXISTS idx_estimate_projects_updated_at ON estimate_projects(updated_at);
CREATE TABLE IF NOT EXISTS input_documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  local_path TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  page_count INTEGER,
  sheet_count INTEGER,
  uploaded_by TEXT,
  uploaded_at TEXT NOT NULL,
  extraction_status TEXT NOT NULL,
  extraction_confidence REAL,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_input_documents_project ON input_documents(project_id);
CREATE INDEX IF NOT EXISTS idx_input_documents_hash ON input_documents(project_id,file_hash);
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
CREATE INDEX IF NOT EXISTS idx_extracted_facts_project ON extracted_facts(project_id);
CREATE INDEX IF NOT EXISTS idx_extracted_facts_type ON extracted_facts(fact_type,fact_key);
CREATE TABLE IF NOT EXISTS activity_events (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  event_type TEXT NOT NULL,
  actor TEXT,
  summary TEXT NOT NULL,
  payload_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_events_project_time ON activity_events(project_id,created_at);
SQL
```

3. Parse the user request into a JSON intake object. Include nulls for unknown fields and do not invent project facts.

```json
{
  "project_id": null,
  "project_name": "Oak Ridge Exterior Renovation",
  "client_name": "Example Client",
  "property_name": "Oak Ridge Apartments",
  "location": "Portland, OR",
  "building_count": 8,
  "unit_count": 124,
  "story_count": 3,
  "renovation_type": "multifamily_exterior",
  "created_by": "requester name or channel identity",
  "user_role": "sales",
  "lead_estimator": "lead estimator name if known",
  "brief_text": "pasted RFP/email/notes",
  "files": [
    {"file_name": "drawings.pdf", "local_path": "/root/.openclaw/workspace/estimator-files/uploads/drawings.pdf", "uploaded_by": "requester"}
  ]
}
```

4. If the user did not supply a project name, derive a short draft title from the property/client/location or ask one concise follow-up question if no safe title exists.

5. Create or update the project record. Generate ids with `uuidgen` when available, otherwise with OpenSSL.

```bash
PROJECT_JSON=/tmp/estimator-intake.json
PROJECT_ID=$(jq -r '.project_id // empty' "$PROJECT_JSON")
if [ -z "$PROJECT_ID" ]; then
  PROJECT_ID=$(uuidgen 2>/dev/null || openssl rand -hex 16)
fi
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)

sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO estimate_projects (
  id, project_name, client_name, property_name, location, building_count, unit_count, story_count,
  renovation_type, status, created_by, lead_estimator, created_at, updated_at
) VALUES (
  '$PROJECT_ID',
  $(jq -r '.project_name' "$PROJECT_JSON" | jq -Rs .),
  $(jq -r '.client_name // empty' "$PROJECT_JSON" | jq -Rs .),
  $(jq -r '.property_name // empty' "$PROJECT_JSON" | jq -Rs .),
  $(jq -r '.location // empty' "$PROJECT_JSON" | jq -Rs .),
  NULLIF('$(jq -r '.building_count // empty' "$PROJECT_JSON")',''),
  NULLIF('$(jq -r '.unit_count // empty' "$PROJECT_JSON")',''),
  NULLIF('$(jq -r '.story_count // empty' "$PROJECT_JSON")',''),
  COALESCE(NULLIF($(jq -r '.renovation_type // "multifamily_exterior"' "$PROJECT_JSON" | jq -Rs .),''),'multifamily_exterior'),
  'draft',
  $(jq -r '.created_by // empty' "$PROJECT_JSON" | jq -Rs .),
  $(jq -r '.lead_estimator // empty' "$PROJECT_JSON" | jq -Rs .),
  '$NOW', '$NOW'
)
ON CONFLICT(id) DO UPDATE SET
  project_name=excluded.project_name,
  client_name=excluded.client_name,
  property_name=excluded.property_name,
  location=excluded.location,
  building_count=excluded.building_count,
  unit_count=excluded.unit_count,
  story_count=excluded.story_count,
  renovation_type=excluded.renovation_type,
  lead_estimator=excluded.lead_estimator,
  updated_at=excluded.updated_at;
SQL
```

6. Store a pasted brief as a text artifact and an extracted user-provided fact when present.

```bash
BRIEF=$(jq -r '.brief_text // empty' "$PROJECT_JSON")
if [ -n "$BRIEF" ]; then
  PROJECT_DIR="${ESTIMATOR_FILE_ROOT}/projects/${PROJECT_ID}"
  mkdir -p "$PROJECT_DIR"
  BRIEF_PATH="$PROJECT_DIR/brief.txt"
  printf '%s\n' "$BRIEF" > "$BRIEF_PATH"
  DOC_ID="doc_$(openssl rand -hex 8)"
  FACT_ID="fact_$(openssl rand -hex 8)"
  HASH=$(sha256sum "$BRIEF_PATH" | awk '{print $1}')
  NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT OR IGNORE INTO input_documents VALUES ('$DOC_ID','$PROJECT_ID','brief.txt','text','$BRIEF_PATH','$HASH',NULL,NULL,$(jq -r '.created_by // empty' "$PROJECT_JSON" | jq -Rs .),'$NOW','complete',1.0,'Pasted user brief','$NOW');
INSERT OR IGNORE INTO extracted_facts VALUES ('$FACT_ID','$PROJECT_ID','$DOC_ID','brief','raw_text',$(printf '%s' "$BRIEF" | jq -Rs .),'brief.txt',$(printf '%s' "$BRIEF" | head -c 500 | jq -Rs .),'user',1.0,'unreviewed','$NOW');
SQL
fi
```

7. Register each uploaded/local file reference. Enforce maximum upload size, copy files into the project folder when they are outside `${ESTIMATOR_FILE_ROOT}`, hash them, classify file type, and leave extraction status as `pending`.

```bash
jq -c '.files[]?' "$PROJECT_JSON" | while read -r file; do
  SRC=$(printf '%s' "$file" | jq -r '.local_path')
  NAME=$(printf '%s' "$file" | jq -r '.file_name // (input_filename // "uploaded-file")')
  [ -f "$SRC" ] || { echo "Missing file: $SRC" >&2; continue; }
  SIZE_MB=$(( ($(stat -c%s "$SRC") + 1048575) / 1048576 ))
  [ "$SIZE_MB" -le "${ESTIMATOR_MAX_UPLOAD_MB}" ] || { echo "File exceeds ${ESTIMATOR_MAX_UPLOAD_MB}MB: $NAME" >&2; continue; }
  PROJECT_DIR="${ESTIMATOR_FILE_ROOT}/projects/${PROJECT_ID}/uploads"
  mkdir -p "$PROJECT_DIR"
  DEST="$PROJECT_DIR/$NAME"
  [ "$SRC" = "$DEST" ] || cp -n "$SRC" "$DEST"
  HASH=$(sha256sum "$DEST" | awk '{print $1}')
  EXT=$(printf '%s' "$NAME" | awk -F. '{print tolower($NF)}')
  case "$EXT" in
    pdf) TYPE=pdf ;;
    xlsx|xls|csv) TYPE=spreadsheet ;;
    jpg|jpeg|png|tif|tiff|heic) TYPE=image ;;
    dwg|dxf|rvt|ifc) TYPE=drawing ;;
    txt|md) TYPE=text ;;
    *) TYPE=unknown ;;
  esac
  DOC_ID="doc_$(openssl rand -hex 8)"
  NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT OR IGNORE INTO input_documents (id, project_id, file_name, file_type, local_path, file_hash, uploaded_by, uploaded_at, extraction_status, notes, created_at)
VALUES ('$DOC_ID','$PROJECT_ID',$(printf '%s' "$NAME" | jq -Rs .),'$TYPE',$(printf '%s' "$DEST" | jq -Rs .),'$HASH',$(printf '%s' "$file" | jq -r '.uploaded_by // empty' | jq -Rs .),'$NOW','pending','Registered during project intake','$NOW');
SQL
done
```

8. Record an activity event for auditability.

```bash
EVENT_ID="evt_$(openssl rand -hex 8)"
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO activity_events VALUES ('$EVENT_ID','$PROJECT_ID','project_intake',$(jq -r '.created_by // empty' "$PROJECT_JSON" | jq -Rs .),'Project intake captured',json_quote(readfile('$PROJECT_JSON')),'$NOW');
SQL
```

9. If an estimator API is available, the equivalent project creation call is:

```bash
curl -s -X POST "http://localhost:3000/api/estimator/projects" \
  -H "Content-Type: application/json" \
  -d @/tmp/estimator-intake.json | jq .
```

Register documents through the API when supported:

```bash
curl -s -X POST "http://localhost:3000/api/estimator/projects/${PROJECT_ID}/documents" \
  -H "Content-Type: application/json" \
  -d '{"files":[{"file_name":"drawings.pdf","local_path":"'"${ESTIMATOR_FILE_ROOT}"'/projects/'"${PROJECT_ID}"'/uploads/drawings.pdf"}]}' | jq .
```

## Output
Return a concise intake summary:

- `project_id`, project name, status.
- Captured metadata and any unknown fields that remain missing.
- Number of files registered and any skipped files with reasons.
- User role and whether final approval is allowed for that role (`lead_estimator` only for final pricing approval).
- Recommended next step: run `document-extraction` for pending documents and `cost-library-import` if a cost spreadsheet was uploaded.

## Error Handling

- Missing DB/file env vars: use the defaults above and mention them in the summary.
- Missing `sqlite3`: tell the user local project storage cannot be initialized until SQLite is installed.
- Oversized file: skip only that file, include the max MB limit and continue with the rest.
- Missing file path: record the project, list the missing files, and ask the user to re-upload or provide valid local paths.
- Duplicate file hash: do not create duplicate document rows for the same project; report it as already registered.
- Unknown user role: store it as `other`, never grant approval privileges, and ask for role clarification if approval is requested.
- API failure: fall back to local SQLite when possible; otherwise show the status code/body and the simplest retry step.
