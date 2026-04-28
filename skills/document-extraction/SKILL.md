---
name: document-extraction
version: 1.0.0
description: "Locally parse estimator PDFs, spreadsheets, photos, and drawings/plans into extracted facts with source page, sheet, snippet, method, and confidence traceability."
user-invocable: false
metadata:
  openclaw:
    requires:
      bins: [bash, curl, jq]
      env: [ESTIMATOR_FILE_ROOT, ESTIMATOR_OCR_ENABLED, TESSERACT_CMD, ESTIMATOR_MAX_UPLOAD_MB]
    primaryEnv: ESTIMATOR_FILE_ROOT
---

# Document Extraction

## Purpose
Extract useful estimating facts from locally stored project documents without sending documents to external services. Create traceable `extracted_facts` records with document id, source page/sheet/image reference, source snippet, extraction method, confidence, and review status.

Use this skill after `project-intake` has registered documents or whenever newly uploaded PDFs, spreadsheets, images, drawings, or text files need extraction.

## Input
The agent may receive:

- `project_id` for an existing estimate project.
- One or more `document_id` values or local file paths under `${ESTIMATOR_FILE_ROOT}`.
- Document types: PDF, scanned PDF, spreadsheet (`.xlsx`, `.xls`, `.csv`), image/photo (`.jpg`, `.png`, `.tif`), drawing/plan export, or text.
- Extraction focus such as scope, dimensions, elevations, material specs, unit counts, building counts, alternates, exclusions, bid instructions, schedule, or assumptions.

## Process

1. Resolve local defaults and check tools.

```bash
: "${ESTIMATOR_FILE_ROOT:=/root/.openclaw/workspace/estimator-files}"
: "${ESTIMATOR_DB_PATH:=/root/.openclaw/workspace/estimator.sqlite}"
: "${ESTIMATOR_OCR_ENABLED:=true}"
: "${TESSERACT_CMD:=/usr/bin/tesseract}"
: "${ESTIMATOR_MAX_UPLOAD_MB:=100}"
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }
command -v sqlite3 >/dev/null || { echo "sqlite3 is required" >&2; exit 1; }
```

2. Create extraction tables/indexes if needed.

```bash
sqlite3 "${ESTIMATOR_DB_PATH}" <<'SQL'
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
SQL
```

3. Select pending documents for the project, or validate the supplied document paths.

```bash
PROJECT_ID="proj_example" # replace from context
sqlite3 -json "${ESTIMATOR_DB_PATH}" \
  "SELECT id, project_id, file_name, file_type, local_path FROM input_documents WHERE project_id='${PROJECT_ID}' AND extraction_status IN ('pending','failed');" \
  | jq . > /tmp/estimator-documents.json
```

4. Enforce file size limits before parsing.

```bash
jq -c '.[]' /tmp/estimator-documents.json | while read -r doc; do
  PATHNAME=$(printf '%s' "$doc" | jq -r '.local_path')
  NAME=$(printf '%s' "$doc" | jq -r '.file_name')
  [ -f "$PATHNAME" ] || { echo "Missing file: $NAME" >&2; continue; }
  SIZE_MB=$(( ($(stat -c%s "$PATHNAME") + 1048575) / 1048576 ))
  [ "$SIZE_MB" -le "${ESTIMATOR_MAX_UPLOAD_MB}" ] || { echo "Too large: $NAME" >&2; continue; }
done
```

5. Extract raw text locally by file type.

For PDFs, prefer embedded text with `pdftotext`; fall back to local OCR only when enabled and available.

```bash
PDF=/path/to/drawings.pdf
OUT=/tmp/extract-pdf.txt
if command -v pdftotext >/dev/null; then
  pdftotext -layout "$PDF" "$OUT"
fi
if [ ! -s "$OUT" ] && [ "${ESTIMATOR_OCR_ENABLED}" = "true" ] && [ -x "${TESSERACT_CMD}" ] && command -v pdftoppm >/dev/null; then
  WORK=$(mktemp -d)
  pdftoppm -r 200 -png "$PDF" "$WORK/page"
  : > "$OUT"
  for img in "$WORK"/*.png; do
    page=$(basename "$img" .png | sed 's/page-//')
    printf '\n--- PAGE %s OCR ---\n' "$page" >> "$OUT"
    "${TESSERACT_CMD}" "$img" stdout >> "$OUT" 2>/dev/null
  done
fi
```

For spreadsheets, convert to CSV/text with Python when available. Preserve sheet names and row numbers.

```bash
SPREADSHEET=/path/to/schedule.xlsx
python3 - "$SPREADSHEET" > /tmp/extract-spreadsheet.jsonl <<'PY'
import json, sys, pathlib
path = pathlib.Path(sys.argv[1])
try:
    import openpyxl
except Exception as e:
    print(json.dumps({"error": f"openpyxl unavailable: {e}"}))
    raise SystemExit(0)
wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
for ws in wb.worksheets:
    for i, row in enumerate(ws.iter_rows(values_only=True), start=1):
        vals = ["" if v is None else str(v) for v in row]
        if any(v.strip() for v in vals):
            print(json.dumps({"sheet": ws.title, "row": i, "values": vals}, ensure_ascii=False))
PY
```

For CSV files:

```bash
CSV=/path/to/file.csv
python3 - "$CSV" > /tmp/extract-csv.jsonl <<'PY'
import csv, json, sys
with open(sys.argv[1], newline='', encoding='utf-8-sig') as f:
    for i, row in enumerate(csv.reader(f), start=1):
        if any(c.strip() for c in row):
            print(json.dumps({"sheet":"csv", "row":i, "values":row}, ensure_ascii=False))
PY
```

For photos/images or plan sheets, run local OCR when enabled.

```bash
IMAGE=/path/to/photo.png
OUT=/tmp/extract-image.txt
if [ "${ESTIMATOR_OCR_ENABLED}" = "true" ] && [ -x "${TESSERACT_CMD}" ]; then
  "${TESSERACT_CMD}" "$IMAGE" stdout > "$OUT" 2>/tmp/tesseract.err
else
  echo "OCR disabled or unavailable" > /tmp/tesseract.err
fi
```

For unsupported CAD/BIM source files (`.dwg`, `.rvt`, `.ifc`) that cannot be parsed locally, mark them as requiring exported PDF/sheets unless a local converter is installed.

```bash
FILE=/path/to/model.dwg
if ! command -v odafileconverter >/dev/null && ! command -v ifcconvert >/dev/null; then
  echo "Unsupported native drawing/model. Ask for PDF sheet export or install a local converter."
fi
```

6. Turn extracted text into structured facts. Favor conservative facts that can be traced to a short snippet. Typical fact types and keys:

- `project`: `location`, `property_name`, `building_count`, `unit_count`, `story_count`.
- `scope`: `siding`, `windows`, `roofing`, `decks_balconies`, `waterproofing`, `painting`, `general_conditions`.
- `quantity`: dimensions, counts, areas, lengths, each with units.
- `specification`: material, manufacturer, product, assembly, finish.
- `alternate`: alternate/additive/deductive bid instructions.
- `exclusion`: stated exclusions or qualifications.
- `schedule`: bid due date, start date, phasing, working hours.
- `risk`: hidden conditions, access constraints, occupied units, hazardous materials, destructive investigation.

7. Insert facts with confidence and traceability. Use confidence around `0.90` for exact spreadsheet values, `0.75-0.85` for embedded PDF text, `0.55-0.75` for OCR, and lower when interpretation is uncertain.

```bash
FACTS_JSONL=/tmp/extracted-facts.jsonl
while read -r fact; do
  FACT_ID="fact_$(openssl rand -hex 8)"
  NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  sqlite3 "${ESTIMATOR_DB_PATH}" <<SQL
INSERT INTO extracted_facts (
  id, project_id, document_id, fact_type, fact_key, fact_value, source_page, source_snippet,
  extraction_method, confidence, review_status, created_at
) VALUES (
  '$FACT_ID',
  $(printf '%s' "$fact" | jq -r '.project_id' | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.document_id // empty' | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.fact_type' | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.fact_key' | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.fact_value' | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.source_page // empty' | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.source_snippet // empty' | head -c 1000 | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.extraction_method' | jq -Rs .),
  $(printf '%s' "$fact" | jq -r '.confidence'),
  'unreviewed',
  '$NOW'
);
SQL
done < "$FACTS_JSONL"
```

Example fact JSONL record:

```json
{"project_id":"proj_123","document_id":"doc_456","fact_type":"scope","fact_key":"siding","fact_value":"Replace damaged fiber cement lap siding at Buildings 1-8","source_page":"page 12","source_snippet":"Remove and replace damaged fiber cement lap siding...","extraction_method":"pdf","confidence":0.82}
```

8. Update document extraction status and aggregate confidence.

```bash
DOC_ID="doc_456"
AVG_CONF=$(sqlite3 "${ESTIMATOR_DB_PATH}" "SELECT COALESCE(AVG(confidence),0) FROM extracted_facts WHERE document_id='${DOC_ID}';")
sqlite3 "${ESTIMATOR_DB_PATH}" "UPDATE input_documents SET extraction_status='complete', extraction_confidence=${AVG_CONF}, notes='Extraction completed locally' WHERE id='${DOC_ID}';"
```

9. If the estimator API is available, inspect extracted facts with:

```bash
curl -s "http://localhost:3000/api/estimator/projects/${PROJECT_ID}/facts" | jq .
```

## Output
Return a concise extraction report:

- Project id and documents processed.
- Count of extracted facts by fact type.
- Low-confidence facts needing review.
- Files skipped or failed with reasons.
- A short list of the most important extracted scope/quantity/specification facts with source page/sheet snippets.
- Recommended next step: run `scope-breakdown` after facts exist, or ask for PDF exports/OCR support if key documents could not be read.

## Error Handling

- OCR disabled/unavailable: extract embedded text where possible; mark images/scanned PDFs as failed or low-confidence and explain how to enable local OCR with `${ESTIMATOR_OCR_ENABLED}` and `${TESSERACT_CMD}`.
- Missing parser (`pdftotext`, `openpyxl`, `sqlite3`): process other document types if possible and list the missing tool.
- Unsupported native drawing/model: ask for a PDF sheet export or local converter; do not claim quantities from unreadable files.
- Ambiguous values: store them with lower confidence and `review_status='unreviewed'`; do not overwrite user-provided facts.
- Oversized files: skip them and cite `${ESTIMATOR_MAX_UPLOAD_MB}`.
- Extraction crash: update the document to `failed`, record notes, and continue with remaining documents.
- No facts found: report that clearly and suggest the smallest next step, such as OCR, a clearer sheet export, or manual fact entry.
