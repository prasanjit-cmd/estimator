import { promises as fs } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Client } = pg;

async function loadEnvFile() {
  const envPath = path.join(process.cwd(), '.env');
  try {
    const envText = await fs.readFile(envPath, 'utf8');
    for (const line of envText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const equalsIndex = trimmed.indexOf('=');
      if (equalsIndex === -1) continue;
      const key = trimmed.slice(0, equalsIndex).trim();
      const value = trimmed.slice(equalsIndex + 1).trim().replace(/^['"]|['"]$/g, '');
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

async function main() {
  await loadEnvFile();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required');
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query('BEGIN');

    await client.query(`
      INSERT INTO estimate_projects (
        id, project_name, client_name, property_name, location,
        building_count, unit_count, story_count, renovation_type,
        status, created_by, lead_estimator
      ) VALUES (
        'proj_lakeview_exterior_2025', 'Lakeview Apartments Exterior Renovation',
        'Northstar Property Group', 'Lakeview Apartments', 'Tacoma, WA',
        6, 144, 3, 'multifamily_exterior', 'awaiting_review',
        'sales@example.com', 'jamie.lead@example.com'
      )
      ON CONFLICT (id) DO UPDATE SET
        project_name = EXCLUDED.project_name,
        status = EXCLUDED.status,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO input_documents (
        id, project_id, file_name, file_type, local_path, file_hash,
        page_count, sheet_count, uploaded_by, extraction_status,
        extraction_confidence, notes
      ) VALUES
        (
          'doc_lakeview_plans', 'proj_lakeview_exterior_2025',
          'Lakeview Exterior Plans.pdf', 'pdf',
          '/estimator-files/uploads/lakeview/exterior-plans.pdf',
          'sha256:lakeview-plans-demo', 42, NULL, 'sales@example.com',
          'complete', 0.8700, 'OCR completed; elevations and details parsed.'
        ),
        (
          'doc_lakeview_costs', 'proj_lakeview_exterior_2025',
          'PNW Exterior Cost Library Q2.xlsx', 'spreadsheet',
          '/estimator-files/uploads/lakeview/pnw-cost-library-q2.xlsx',
          'sha256:pnw-cost-library-q2-demo', NULL, 4, 'jamie.lead@example.com',
          'complete', 0.9600, 'Strict cost library import validated.'
        )
      ON CONFLICT (id) DO UPDATE SET
        extraction_status = EXCLUDED.extraction_status,
        extraction_confidence = EXCLUDED.extraction_confidence,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO extracted_facts (
        id, project_id, document_id, fact_type, fact_key, fact_value,
        source_page, source_snippet, extraction_method, confidence, review_status
      ) VALUES
        (
          'fact_siding_area', 'proj_lakeview_exterior_2025', 'doc_lakeview_plans',
          'quantity', 'fiber_cement_siding_area', '28600', 'A2.1-A2.6',
          'Exterior elevations show approx. 28,600 SF fiber cement siding replacement.',
          'ocr', 0.8400, 'accepted'
        ),
        (
          'fact_window_count', 'proj_lakeview_exterior_2025', 'doc_lakeview_plans',
          'quantity', 'vinyl_window_count', '312', 'A5.0',
          'Window schedule lists 312 vinyl replacement windows.',
          'pdf', 0.9200, 'accepted'
        ),
        (
          'fact_deck_scope', 'proj_lakeview_exterior_2025', 'doc_lakeview_plans',
          'scope', 'balcony_membrane_recoat', 'included', 'A7.2',
          'Balcony notes call for traffic coating at existing elevated decks.',
          'ocr', 0.7800, 'unreviewed'
        )
      ON CONFLICT (id) DO UPDATE SET
        fact_value = EXCLUDED.fact_value,
        review_status = EXCLUDED.review_status,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO cost_library_versions (
        id, library_name, source_file_name, source_file_hash,
        effective_date, imported_by, validation_status, validation_errors_json
      ) VALUES (
        'clv_pnw_exterior_q2_2025', 'PNW Exterior Renovation Cost Library',
        'PNW Exterior Cost Library Q2.xlsx', 'sha256:pnw-cost-library-q2-demo',
        '2025-04-01', 'jamie.lead@example.com', 'valid', '[]'::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        validation_status = EXCLUDED.validation_status,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO cost_items (
        id, library_version_id, item_code, description, scope_category, unit,
        material_unit_cost, labor_unit_cost, equipment_unit_cost,
        production_rate, waste_factor, default_markup_pct, notes
      ) VALUES
        (
          'cost_fc_siding_replace', 'clv_pnw_exterior_q2_2025', 'EXT-SID-FC-001',
          'Remove and replace fiber cement lap siding with WRB prep', 'siding', 'SF',
          5.85, 7.40, 0.55, 180.0000, 0.1000, 0.1500,
          'Includes standard trim interface labor; excludes rot repair.'
        ),
        (
          'cost_vinyl_window_replace', 'clv_pnw_exterior_q2_2025', 'EXT-WIN-VIN-004',
          'Replace vinyl window, average multifamily unit size', 'windows', 'EA',
          315.00, 220.00, 18.00, 6.0000, 0.0300, 0.1500,
          'Average blended size; final ordering requires field verification.'
        ),
        (
          'cost_balcony_membrane_recoat', 'clv_pnw_exterior_q2_2025', 'EXT-DEC-MEM-002',
          'Prep and recoat balcony traffic membrane', 'decks_balconies', 'SF',
          4.25, 5.10, 0.65, 240.0000, 0.0800, 0.1500,
          'Assumes existing substrate is sound.'
        )
      ON CONFLICT (library_version_id, item_code) DO UPDATE SET
        description = EXCLUDED.description,
        material_unit_cost = EXCLUDED.material_unit_cost,
        labor_unit_cost = EXCLUDED.labor_unit_cost,
        equipment_unit_cost = EXCLUDED.equipment_unit_cost,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO assumptions (
        id, project_id, question, category, impact, owner_role,
        answer, answered_by, answered_at, status, priority, source_fact_id
      ) VALUES
        (
          'asm_rot_repair_allowance', 'proj_lakeview_exterior_2025',
          'Should hidden sheathing/rot repair be carried as an allowance or excluded?',
          'siding', 'pricing', 'lead_estimator', NULL, NULL, NULL,
          'open', 'high', 'fact_siding_area'
        ),
        (
          'asm_window_field_verify', 'proj_lakeview_exterior_2025',
          'Are the window counts field-verified or plan-derived only?',
          'windows', 'confidence', 'pm',
          'Plan-derived for budget; field verification required before procurement.',
          'pm@example.com', NOW(), 'answered', 'medium', 'fact_window_count'
        )
      ON CONFLICT (id) DO UPDATE SET
        status = EXCLUDED.status,
        answer = EXCLUDED.answer,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO scope_items (
        id, project_id, scope_category, description, inclusion_status,
        source_fact_id, confidence, review_status
      ) VALUES
        (
          'scope_siding_replace', 'proj_lakeview_exterior_2025', 'siding',
          'Replace existing lap siding with fiber cement siding across residential buildings.',
          'included', 'fact_siding_area', 0.8400, 'reviewed'
        ),
        (
          'scope_window_replace', 'proj_lakeview_exterior_2025', 'windows',
          'Replace vinyl windows per schedule.',
          'included', 'fact_window_count', 0.9200, 'reviewed'
        ),
        (
          'scope_balcony_membrane', 'proj_lakeview_exterior_2025', 'decks_balconies',
          'Prepare and recoat existing balcony traffic membranes.',
          'allowance', 'fact_deck_scope', 0.7600, 'draft'
        )
      ON CONFLICT (id) DO UPDATE SET
        confidence = EXCLUDED.confidence,
        review_status = EXCLUDED.review_status,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO takeoff_quantities (
        id, project_id, scope_item_id, quantity, unit, measurement_method,
        source_document_id, source_page, source_snippet, confidence,
        confirmed, confirmed_by, confirmed_at, notes
      ) VALUES
        (
          'takeoff_siding_sf', 'proj_lakeview_exterior_2025', 'scope_siding_replace',
          28600.0000, 'SF', 'extracted', 'doc_lakeview_plans', 'A2.1-A2.6',
          'Elevation takeoff: 28,600 SF siding', 0.8400,
          TRUE, 'jamie.lead@example.com', NOW(), 'Confirmed against elevation summary.'
        ),
        (
          'takeoff_windows_ea', 'proj_lakeview_exterior_2025', 'scope_window_replace',
          312.0000, 'EA', 'extracted', 'doc_lakeview_plans', 'A5.0',
          'Window schedule total: 312', 0.9200,
          FALSE, NULL, NULL, 'Requires field verification before final buyout.'
        ),
        (
          'takeoff_balcony_sf', 'proj_lakeview_exterior_2025', 'scope_balcony_membrane',
          7400.0000, 'SF', 'inferred', 'doc_lakeview_plans', 'A7.2',
          'Estimated balcony membrane area from deck schedule.', 0.7000,
          FALSE, NULL, NULL, 'Allowance quantity pending review.'
        )
      ON CONFLICT (id) DO UPDATE SET
        quantity = EXCLUDED.quantity,
        confirmed = EXCLUDED.confirmed,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO estimate_line_items (
        id, project_id, scope_item_id, takeoff_quantity_id, cost_item_id,
        description, quantity, unit, material_cost, labor_cost, equipment_cost,
        waste_cost, subtotal, markup_pct, contingency_pct, total,
        low_range_total, high_range_total, pricing_status, override_reason, confidence
      ) VALUES
        (
          'line_siding_replace', 'proj_lakeview_exterior_2025', 'scope_siding_replace',
          'takeoff_siding_sf', 'cost_fc_siding_replace',
          'Fiber cement siding replacement', 28600.0000, 'SF',
          167310.00, 211640.00, 15730.00, 16731.00,
          411411.00, 0.1500, 0.0500, 496328.78,
          471512.34, 5460.00 + 496328.78, 'reviewed', NULL, 0.8200
        ),
        (
          'line_windows_replace', 'proj_lakeview_exterior_2025', 'scope_window_replace',
          'takeoff_windows_ea', 'cost_vinyl_window_replace',
          'Vinyl window replacement', 312.0000, 'EA',
          98280.00, 68640.00, 5616.00, 2948.40,
          175484.40, 0.1500, 0.0700, 215871.06,
          194283.95, 237458.17, 'draft', NULL, 0.7600
        ),
        (
          'line_balcony_membrane', 'proj_lakeview_exterior_2025', 'scope_balcony_membrane',
          'takeoff_balcony_sf', 'cost_balcony_membrane_recoat',
          'Balcony traffic membrane recoat allowance', 7400.0000, 'SF',
          31450.00, 37740.00, 4810.00, 2516.00,
          76516.00, 0.1500, 0.1000, 96742.74,
          82231.33, 116091.29, 'blocked', 'Allowance quantity pending lead review', 0.6400
        )
      ON CONFLICT (id) DO UPDATE SET
        total = EXCLUDED.total,
        pricing_status = EXCLUDED.pricing_status,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO exclusions (
        id, project_id, scope_category, statement, client_facing,
        source_type, source_id, review_status
      ) VALUES
        (
          'exc_rot_repair', 'proj_lakeview_exterior_2025', 'siding',
          'Hidden structural framing, sheathing rot, and water-damage repair are excluded unless specifically authorized by change order.',
          TRUE, 'assumption', 'asm_rot_repair_allowance', 'draft'
        ),
        (
          'exc_hazmat', 'proj_lakeview_exterior_2025', 'general_conditions',
          'Hazardous material testing, abatement, and disposal are excluded.',
          TRUE, 'manual', NULL, 'reviewed'
        )
      ON CONFLICT (id) DO UPDATE SET
        statement = EXCLUDED.statement,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO risk_items (
        id, project_id, risk_category, description, severity, probability,
        pricing_impact, confidence_impact, mitigation, owner_role, status
      ) VALUES
        (
          'risk_hidden_rot', 'proj_lakeview_exterior_2025', 'hidden_conditions',
          'Existing siding removal may expose sheathing or framing deterioration.',
          'high', 'medium', 'Could materially increase siding scope through change orders.',
          0.1800, 'Carry allowance or explicit exclusion; recommend preconstruction probes.',
          'lead_estimator', 'open'
        ),
        (
          'risk_window_lead_time', 'proj_lakeview_exterior_2025', 'procurement',
          'Window package may have extended lead times after field verification.',
          'medium', 'medium', 'Potential schedule impact; limited direct pricing impact.',
          0.0800, 'Confirm dimensions early and place order after approval.',
          'pm', 'acknowledged'
        )
      ON CONFLICT (id) DO UPDATE SET
        status = EXCLUDED.status,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO approval_records (
        id, project_id, approver, approver_role, approved_total,
        low_range_total, high_range_total, approval_notes, package_version
      ) VALUES (
        'appr_lakeview_budget_v1', 'proj_lakeview_exterior_2025',
        'jamie.lead@example.com', 'lead_estimator', 808942.58,
        748027.62, 900000.00, 'Budget package approved for internal review only.', 1
      )
      ON CONFLICT (project_id, package_version) DO UPDATE SET
        approved_total = EXCLUDED.approved_total,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO output_artifacts (
        id, project_id, approval_record_id, artifact_type, local_path,
        package_version, generated_by, status
      ) VALUES
        (
          'artifact_lakeview_markdown_v1', 'proj_lakeview_exterior_2025',
          'appr_lakeview_budget_v1', 'markdown',
          '/estimator-files/outputs/lakeview/package-v1/estimate.md', 1,
          'approval-output', 'generated'
        ),
        (
          'artifact_lakeview_spreadsheet_v1', 'proj_lakeview_exterior_2025',
          'appr_lakeview_budget_v1', 'spreadsheet',
          '/estimator-files/outputs/lakeview/package-v1/estimate.xlsx', 1,
          'approval-output', 'generated'
        )
      ON CONFLICT (id) DO UPDATE SET
        status = EXCLUDED.status,
        updated_at = NOW()
    `);

    await client.query(`
      INSERT INTO activity_events (
        id, project_id, event_type, actor, summary, payload_json
      ) VALUES
        (
          'evt_lakeview_created', 'proj_lakeview_exterior_2025', 'project.created',
          'sales@example.com', 'Created Lakeview Apartments exterior renovation estimate.',
          '{"source":"seed"}'::jsonb
        ),
        (
          'evt_lakeview_priced', 'proj_lakeview_exterior_2025', 'pricing.calculated',
          'pricing-engine', 'Calculated draft line-item pricing from Q2 cost library.',
          '{"line_item_count":3,"blocked_count":1}'::jsonb
        ),
        (
          'evt_lakeview_approved', 'proj_lakeview_exterior_2025', 'approval.recorded',
          'jamie.lead@example.com', 'Recorded lead estimator budget approval for package version 1.',
          '{"package_version":1}'::jsonb
        )
      ON CONFLICT (id) DO UPDATE SET
        summary = EXCLUDED.summary,
        updated_at = NOW()
    `);

    await client.query('COMMIT');
    console.log('Seed data inserted');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
