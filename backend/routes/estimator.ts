import { Router } from 'express';

const router = Router();

router.get('/projects', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects', description: 'List estimate projects with status, totals, confidence range, blockers, and last updated.' });
});

router.post('/projects', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects', description: 'Create an estimate project.' });
});

router.get('/projects', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects', description: 'Return project header, extracted summary, totals, approval status, and package versions.' });
});

router.get('/projects/documents', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/documents', description: 'Return uploaded documents and extraction state.' });
});

router.post('/projects/documents', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/documents', description: 'Register uploaded local files and start manual extraction workflow.' });
});

router.get('/projects/facts', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/facts', description: 'Return extracted facts with source traceability.' });
});

router.post('/cost-libraries/import', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/cost-libraries/import', description: 'Import and validate strict cost-library spreadsheet.' });
});

router.get('/cost-libraries/items', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/cost-libraries/items', description: 'Return imported cost items and validation metadata.' });
});

router.get('/projects/assumptions', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/assumptions', description: 'Return open and answered assumptions.' });
});

router.post('/projects/assumptions/answer', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/assumptions/answer', description: 'Record an assumption answer and affected downstream items.' });
});

router.get('/projects/scope-items', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/scope-items', description: 'Return scope breakdown by category and inclusion status.' });
});

router.get('/projects/takeoff', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/takeoff', description: 'Return quantity register with confidence and confirmation state.' });
});

router.patch('/projects/takeoff', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/takeoff', description: 'Edit or confirm a takeoff quantity.' });
});

router.get('/projects/pricing', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/pricing', description: 'Return estimate line items, cost source, range, warnings, and totals.' });
});

router.patch('/projects/pricing', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/pricing', description: 'Edit pricing, override reason, markup, contingency, or cost mapping.' });
});

router.get('/projects/exclusions', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/exclusions', description: 'Return exclusions and clarifications.' });
});

router.get('/projects/risks', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/risks', description: 'Return risk matrix.' });
});

router.get('/projects/review-summary', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/review-summary', description: 'Return lead-estimator review checklist, blockers, pricing warnings, and internal summary.' });
});

router.post('/projects/approve', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/approve', description: 'Lead-estimator-only final pricing approval.' });
});

router.post('/projects/outputs/generate', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/outputs/generate', description: 'Generate PDF, Markdown, and spreadsheet artifacts with approval guardrails.' });
});

router.get('/projects/outputs', (_req, res) => {
  res.json({ placeholder: true, endpoint: '/projects/outputs', description: 'Return artifact links, timestamps, package versions, and approval status.' });
});

export default router;
