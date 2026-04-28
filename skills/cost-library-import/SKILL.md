---
name: cost-library-import
version: 1.0.0
description: "Validate and import strict user-uploaded estimator cost-library spreadsheets, create cost-library versions, and record row-level validation errors."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_DB_PATH, ESTIMATOR_FILE_ROOT, ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS]
    primaryEnv: ESTIMATOR_DB_PATH
---

# Cost Library Import

## Purpose
Import a user-provided cost-library spreadsheet into local estimator storage with strict validation, versioning, file hashing, row-level validation errors, and staleness awareness.

Use this skill when a user uploads or references a spreadsheet containing local unit costs for estimator pricing. Do not use it for takeoff spreadsheets, bid forms, or project documents unless the user identifies them as cost libraries.

## Input
The agent may receive:

- A local spreadsheet path under `${ESTIMATOR_FILE_ROOT}` or an uploaded file reference.
- Library metadata: library name, effective date, importer identity.
- Optional import mode: dry-run validation only or import valid rows.
- Cost item rows with strict expected columns:
  - `item_code` (required, unique within version)
  - `description` (required)
  - `scope_category` (required: `siding`, `windows`, `roofing`, `decks_balconies`, `waterproofing`, `painting`, `general_conditions`)
  - `unit` (required)
  - `material_unit_cost`, `labor_unit_cost`, `equipment_unit_cost` (numeric, at least one cost should be present)
  - `production_rate` (optional numeric)
  - `waste_factor` (optional decimal, usually 0-1)
  - `default_markup_pct` (optional decimal, usually 0-1)
  - `notes` (optional)

## Process

1. Resolve defaults and validate tools.

```bash
: "${ESTIMATOR_DB_PATH:=/root/.openclaw/workspace/estimator.sqlite}"
: "${ESTIMATOR_FILE_ROOT:=/root/.openclaw/workspace/estimator-files}"
: "${ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS:=90}"
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }
command -v sqlite3 >/dev/null || { echo "sqlite3 is required" >&2; exit 1; }
mkdir -p "${ESTIMATOR_FILE_ROOT}/cost-libraries" "$(dirname "${ESTIMATOR_DB_PATH}")"
```

2. Create the cost-library tables if needed.

```bash
sqlite3 "${ESTIMATOR_DB_PATH}" <<'SQL'
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS cost_library_versions (
  id TEXT PRIMARY KEY,
  library_name TEXT NOT NULL,
  source_file_name TEXT NOT NULL,
  source_file_hash TEXT NOT NULL,
  effective_date TEXT,
  imported_by TEXT,
  imported_at TEXT NOT NULL,
  validation_status TEXT NOT NULL,
  validation_errors_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cost_library_versions_effective_date ON cost_library_versions(effective_date);
CREATE TABLE IF NOT EXISTS cost_items (
  id TEXT PRIMARY KEY,
  library_version_id TEXT NOT NULL,
  item_code TEXT NOT NULL,
  description TEXT NOT NULL,
  scope_category TEXT NOT NULL,
  unit TEXT NOT NULL,
  material_unit_cost REAL,
  labor_unit_cost REAL,
  equipment_unit_cost REAL,
  production_rate REAL,
  waste_factor REAL,
  default_markup_pct REAL,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cost_items_library ON cost_items(library_version_id);
CREATE INDEX IF NOT EXISTS idx_cost_items_scope ON cost_items(scope_category);
CREATE UNIQUE INDEX IF NOT EXISTS unique_cost_item_code ON cost_items(library_version_id,item_code);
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

3. Copy the spreadsheet into versioned local storage and compute its hash. Do not mutate the source file.

```bash
SOURCE_FILE=/path/to/cost-library.xlsx
LIBRARY_NAME="Local Exterior Cost Library"
EFFECTIVE_DATE="2025-01-01"
IMPORTED_BY="requester"

[ -f "$SOURCE_FILE" ] || { echo "Missing cost library file: $SOURCE_FILE" >&2; exit 1; }
HASH=$(sha256sum "$SOURCE_FILE" | awk '{print $1}')
VERSION_ID="clv_$(openssl rand -hex 8)"
DEST_DIR="${ESTIMATOR_FILE_ROOT}/cost-libraries/${VERSION_ID}"
mkdir -p "$DEST_DIR"
DEST_FILE="$DEST_DIR/$(basename "$SOURCE_FILE")"
cp "$SOURCE_FILE" "$DEST_FILE"
```

4. Parse the spreadsheet into normalized JSONL. Prefer CSV directly for `.csv`; use Python/openpyxl for `.xlsx`/`.xls`. Accept the first sheet by default unless the user names a sheet.

```bash
python3 - "$DEST_FILE" > /tmp/cost-library-rows.jsonl <<'PY'
import csv, json, pathlib, sys
path = pathlib.Path(sys.argv[1])
required = ["item_code","description","scope_category","unit"]
headers = None
rows = []
if path.suffix.lower() == ".csv":
    with open(path, newline='', encoding='utf-8-sig') as f:
        reader = csv.DictReader(f)
        headers = [h.strip() for h in (reader.fieldnames or [])]
        for i, row in enumerate(reader, start=2):
            rows.append((i, {k.strip(): (v.strip() if isinstance(v, str) else v) for k, v in row.items()}))
else:
    try:
        import openpyxl
    except Exception as e:
        print(json.dumps({"_fatal": f"openpyxl unavailable: {e}"}))
        raise SystemExit(0)
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    ws = wb.worksheets[0]
    raw_headers = ["" if v is None else str(v).strip() for v in next(ws.iter_rows(values_only=True))]
    headers = raw_headers
    for i, vals in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        row = {headers[idx]: ("" if v is None else str(v).strip()) for idx, v in enumerate(vals) if idx < len(headers) and headers[idx]}
        if any(str(v).strip() for v in row.values()):
            rows.append((i, row))
for line_no, row in rows:
    row["_row"] = line_no
    print(json.dumps(row, ensure_ascii=False))
PY
```

5. Validate headers and every row. Record row-level errors and do not import invalid rows into `cost_items`.

```bash
python3 - /tmp/cost-library-rows.jsonl > /tmp/cost-library-validation.json <<'PY'
import json, sys
required = ["item_code","description","scope_category","unit"]
allowed_scope = {"siding","windows","roofing","decks_balconies","waterproofing","painting","general_conditions"}
numeric_fields = ["material_unit_cost","labor_unit_cost","equipment_unit_cost","production_rate","waste_factor","default_markup_pct"]
seen = set()
errors = []
valid = []

def num(v):
    if v in (None, ""):
        return None
    try:
        return float(str(v).replace(",", "").replace("$", ""))
    except Exception:
        return "ERR"

with open(sys.argv[1], encoding='utf-8') as f:
    for raw in f:
        row = json.loads(raw)
        if "_fatal" in row:
            errors.append({"row": None, "field": "file", "message": row["_fatal"]})
            continue
        r = row.get("_row")
        row_errors = []
        for field in required:
            if not str(row.get(field, "")).strip():
                row_errors.append({"row": r, "field": field, "message": "required"})
        code = str(row.get("item_code", "")).strip()
        if code and code in seen:
            row_errors.append({"row": r, "field": "item_code", "message": "duplicate item_code in file"})
        seen.add(code)
        scope = str(row.get("scope_category", "")).strip()
        if scope and scope not in allowed_scope:
            row_errors.append({"row": r, "field": "scope_category", "message": f"must be one of {sorted(allowed_scope)}"})
        costs_present = False
        clean_nums = {}
        for field in numeric_fields:
            val = num(row.get(field, ""))
            if val == "ERR":
                row_errors.append({"row": r, "field": field, "message": "must be numeric"})
            else:
                clean_nums[field] = val
                if field.endswith("unit_cost") and val is not None:
                    costs_present = True
        if not costs_present:
            row_errors.append({"row": r, "field": "unit_cost", "message": "at least one material/labor/equipment unit cost is required"})
        for pct in ("waste_factor", "default_markup_pct"):
            val = clean_nums.get(pct)
            if val is not None and not (0 <= val <= 1):
                row_errors.append({"row": r, "field": pct, "message": "must be a decimal between 0 and 1"})
        if row_errors:
            errors.extend(row_errors)
        else:
            for k, v in clean_nums.items():
                row[k] = v
            valid.append(row)
print(json.dumps({"validation_status": "valid" if not errors else "failed", "errors": errors, "valid_rows": valid}, ensure_ascii=False))
PY
jq '.errors' /tmp/cost-library-validation.json
```

6. Insert a version row whether validation passes or fails. Insert cost items only when validation passes, unless the user explicitly requests importing valid rows from a partially invalid file.

```bash
STATUS=$(jq -r '.validation_status' /tmp/cost-library-validation.json)
ERRORS=$(jq -c '.errors' /tmp/cost-library-validation.json)
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)

sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO cost_library_versions (
  id, library_name, source_file_name, source_file_hash, effective_date, imported_by,
  imported_at, validation_status, validation_errors_json, created_at
) VALUES (
  '$VERSION_ID',
  $(printf '%s' "$LIBRARY_NAME" | jq -Rs .),
  $(basename "$DEST_FILE" | jq -Rs .),
  '$HASH',
  $(printf '%s' "$EFFECTIVE_DATE" | jq -Rs .),
  $(printf '%s' "$IMPORTED_BY" | jq -Rs .),
  '$NOW',
  '$STATUS',
  $(printf '%s' "$ERRORS" | jq -Rs .),
  '$NOW'
);
SQL

if [ "$STATUS" = "valid" ]; then
  jq -c '.valid_rows[]' /tmp/cost-library-validation.json | while read -r row; do
    ITEM_ID="ci_$(openssl rand -hex 8)"
    sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO cost_items (
  id, library_version_id, item_code, description, scope_category, unit,
  material_unit_cost, labor_unit_cost, equipment_unit_cost, production_rate,
  waste_factor, default_markup_pct, notes, created_at
) VALUES (
  '$ITEM_ID','$VERSION_ID',
  $(printf '%s' "$row" | jq -r '.item_code' | jq -Rs .),
  $(printf '%s' "$row" | jq -r '.description' | jq -Rs .),
  $(printf '%s' "$row" | jq -r '.scope_category' | jq -Rs .),
  $(printf '%s' "$row" | jq -r '.unit' | jq -Rs .),
  $(printf '%s' "$row" | jq -r '.material_unit_cost // "NULL"'),
  $(printf '%s' "$row" | jq -r '.labor_unit_cost // "NULL"'),
  $(printf '%s' "$row" | jq -r '.equipment_unit_cost // "NULL"'),
  $(printf '%s' "$row" | jq -r '.production_rate // "NULL"'),
  $(printf '%s' "$row" | jq -r '.waste_factor // "NULL"'),
  $(printf '%s' "$row" | jq -r '.default_markup_pct // "NULL"'),
  $(printf '%s' "$row" | jq -r '.notes // empty' | jq -Rs .),
  '$NOW'
);
SQL
  done
fi
```

7. Check library staleness from the effective date when present.

```bash
if [ -n "$EFFECTIVE_DATE" ]; then
  AGE_DAYS=$(( ( $(date -u +%s) - $(date -u -d "$EFFECTIVE_DATE" +%s 2>/dev/null || echo 0) ) / 86400 ))
  if [ "$AGE_DAYS" -gt "${ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS}" ]; then
    echo "Warning: cost library effective date is ${AGE_DAYS} days old; threshold is ${ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS}."
  fi
fi
```

8. Record an activity event.

```bash
EVENT_ID="evt_$(openssl rand -hex 8)"
SUMMARY="Cost library import ${STATUS}: ${LIBRARY_NAME}"
sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO activity_events VALUES ('$EVENT_ID',NULL,'cost_library_import',$(printf '%s' "$IMPORTED_BY" | jq -Rs .),$(printf '%s' "$SUMMARY" | jq -Rs .),$(jq -c '{version_id: env.VERSION_ID, validation: .validation_status, error_count: (.errors|length)}' /tmp/cost-library-validation.json | jq -Rs .),'$NOW');
SQL
```

9. If an estimator API is available, the equivalent import call is:

```bash
curl -s -X POST "http://localhost:3000/api/estimator/cost-libraries/import" \
  -H "Content-Type: application/json" \
  -d '{
    "library_name": "Local Exterior Cost Library",
    "effective_date": "2025-01-01",
    "imported_by": "requester",
    "local_path": "'"$DEST_FILE"'"
  }' | jq .
```

Inspect imported items:

```bash
curl -s "http://localhost:3000/api/estimator/cost-libraries/${VERSION_ID}/items" | jq .
```

## Output
Return a concise import report:

- `library_version_id`, library name, source file, effective date, and validation status.
- Count of imported cost items when valid.
- Row-level validation errors grouped by row and field when invalid.
- Duplicate codes, missing required columns, invalid scope categories, nonnumeric costs, and stale library warnings.
- Whether the library is fresh relative to `${ESTIMATOR_COST_LIBRARY_MAX_AGE_DAYS}`.
- Recommended next step: fix validation errors and re-upload, or run `pricing-engine` after a valid library is available.

## Error Handling

- Missing file: stop before creating a version and ask for a valid local path or upload.
- Missing parser: for `.xlsx`, explain that `openpyxl` is needed or ask for CSV; for `.csv`, use Python standard library.
- Invalid headers: create a failed version with validation errors if the file was copied and hashed; do not import items.
- Duplicate item codes: fail validation and report each offending row.
- Partial invalid rows: default to no `cost_items` import; only import valid rows if the user explicitly approves partial import.
- Stale effective date: import can continue, but flag the version for pricing warnings.
- DB insert failure: preserve the copied source file, show the SQLite error, and do not claim the library is imported.
