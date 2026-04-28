import { Router } from 'express';

const router = Router();

const ok = (endpoint: string, description: string, extra: Record<string, unknown> = {}) => ({
  ok: true,
  endpoint,
  description,
  ...extra,
});

router.get('/projects', (_req, res) => {
  res.json(ok('/projects', 'List estimate projects with status, totals, confidence range, blockers, and last updated.', { projects: [] }));
});

router.post('/projects', (req, res) => {
  res.status(201).json(ok('/projects', 'Create an estimate project.', { project: req.body ?? {} }));
});

router.get('/projects/:projectId', (req, res) => {
  res.json(ok('/projects/:projectId', 'Return project header, extracted summary, totals, approval status, and package versions.', { projectId: req.params.projectId }));
});

router.get('/projects/:projectId/documents', (req, res) => {
  res.json(ok('/projects/:projectId/documents', 'Return uploaded documents and extraction state.', { projectId: req.params.projectId, documents: [] }));
});

router.post('/projects/:projectId/documents', (req, res) => {
  res.status(201).json(ok('/projects/:projectId/documents', 'Register uploaded local files and start manual extraction workflow.', { projectId: req.params.projectId, document: req.body ?? {} }));
});

router.get('/projects/:projectId/facts', (req, res) => {
  res.json(ok('/projects/:projectId/facts', 'Return extracted facts with source traceability.', { projectId: req.params.projectId, facts: [] }));
});

router.post('/cost-libraries/import', (req, res) => {
  res.status(201).json(ok('/cost-libraries/import', 'Import and validate strict cost-library spreadsheet.', { import: req.body ?? {} }));
});

router.get('/cost-libraries/:libraryVersionId/items', (req, res) => {
  res.json(ok('/cost-libraries/:libraryVersionId/items', 'Return imported cost items and validation metadata.', { libraryVersionId: req.params.libraryVersionId, items: [] }));
});

router.get('/projects/:projectId/assumptions', (req, res) => {
  res.json(ok('/projects/:projectId/assumptions', 'Return open and answered assumptions.', { projectId: req.params.projectId, assumptions: [] }));
});

router.post('/projects/:projectId/assumptions/answer', (req, res) => {
  res.json(ok('/projects/:projectId/assumptions/answer', 'Record an assumption answer and affected downstream items.', { projectId: req.params.projectId, answer: req.body ?? {} }));
});

router.get('/projects/:projectId/scope-items', (req, res) => {
  res.json(ok('/projects/:projectId/scope-items', 'Return scope breakdown by category and inclusion status.', { projectId: req.params.projectId, scopeItems: [] }));
});

router.get('/projects/:projectId/takeoff', (req, res) => {
  res.json(ok('/projects/:projectId/takeoff', 'Return quantity register with confidence and confirmation state.', { projectId: req.params.projectId, takeoff: [] }));
});

router.patch('/projects/:projectId/takeoff', (req, res) => {
  res.json(ok('/projects/:projectId/takeoff', 'Edit or confirm a takeoff quantity.', { projectId: req.params.projectId, update: req.body ?? {} }));
});

router.get('/projects/:projectId/pricing', (req, res) => {
  res.json(ok('/projects/:projectId/pricing', 'Return estimate line items, cost source, range, warnings, and totals.', { projectId: req.params.projectId, lineItems: [], totals: { subtotal: 0, total: 0 } }));
});

router.patch('/projects/:projectId/pricing', (req, res) => {
  res.json(ok('/projects/:projectId/pricing', 'Edit pricing, override reason, markup, contingency, or cost mapping.', { projectId: req.params.projectId, update: req.body ?? {} }));
});

router.get('/projects/:projectId/exclusions', (req, res) => {
  res.json(ok('/projects/:projectId/exclusions', 'Return exclusions and clarifications.', { projectId: req.params.projectId, exclusions: [] }));
});

router.get('/projects/:projectId/risks', (req, res) => {
  res.json(ok('/projects/:projectId/risks', 'Return risk matrix.', { projectId: req.params.projectId, risks: [] }));
});

router.get('/projects/:projectId/review-summary', (req, res) => {
  res.json(ok('/projects/:projectId/review-summary', 'Return lead-estimator review checklist, blockers, pricing warnings, and internal summary.', { projectId: req.params.projectId, blockers: [], warnings: [] }));
});

router.post('/projects/:projectId/approve', (req, res) => {
  res.json(ok('/projects/:projectId/approve', 'Lead-estimator-only final pricing approval.', { projectId: req.params.projectId, approval: req.body ?? {} }));
});

router.post('/projects/:projectId/outputs/generate', (req, res) => {
  res.status(201).json(ok('/projects/:projectId/outputs/generate', 'Generate PDF, Markdown, and spreadsheet artifacts with approval guardrails.', { projectId: req.params.projectId, request: req.body ?? {} }));
});

router.get('/projects/:projectId/outputs', (req, res) => {
  res.json(ok('/projects/:projectId/outputs', 'Return artifact links, timestamps, package versions, and approval status.', { projectId: req.params.projectId, outputs: [] }));
});

export default router;
