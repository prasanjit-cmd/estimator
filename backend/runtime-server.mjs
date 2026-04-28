import path from 'path';
import express from 'express';
import cors from 'cors';

const app = express();
const port = Number(process.env.PORT || 3100);
const ok = (endpoint, description, extra = {}) => ({ ok: true, endpoint, description, ...extra });

app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.get('/health', (_req, res) => res.json({ ok: true }));

const router = express.Router();
router.get('/projects', (_req, res) => res.json(ok('/projects', 'List estimate projects with status, totals, confidence range, blockers, and last updated.', { projects: [] })));
router.post('/projects', (req, res) => res.status(201).json(ok('/projects', 'Create an estimate project.', { project: req.body ?? {} })));
router.get('/projects/:projectId', (req, res) => res.json(ok('/projects/:projectId', 'Return project header, extracted summary, totals, approval status, and package versions.', { projectId: req.params.projectId })));
router.get('/projects/:projectId/documents', (req, res) => res.json(ok('/projects/:projectId/documents', 'Return uploaded documents and extraction state.', { projectId: req.params.projectId, documents: [] })));
router.get('/projects/:projectId/facts', (req, res) => res.json(ok('/projects/:projectId/facts', 'Return extracted facts with source traceability.', { projectId: req.params.projectId, facts: [] })));
router.get('/cost-libraries/:libraryVersionId/items', (req, res) => res.json(ok('/cost-libraries/:libraryVersionId/items', 'Return imported cost items and validation metadata.', { libraryVersionId: req.params.libraryVersionId, items: [] })));
router.get('/projects/:projectId/assumptions', (req, res) => res.json(ok('/projects/:projectId/assumptions', 'Return open and answered assumptions.', { projectId: req.params.projectId, assumptions: [] })));
router.get('/projects/:projectId/scope-items', (req, res) => res.json(ok('/projects/:projectId/scope-items', 'Return scope breakdown by category and inclusion status.', { projectId: req.params.projectId, scopeItems: [] })));
router.get('/projects/:projectId/takeoff', (req, res) => res.json(ok('/projects/:projectId/takeoff', 'Return quantity register with confidence and confirmation state.', { projectId: req.params.projectId, takeoff: [] })));
router.get('/projects/:projectId/pricing', (req, res) => res.json(ok('/projects/:projectId/pricing', 'Return estimate line items, cost source, range, warnings, and totals.', { projectId: req.params.projectId, lineItems: [], totals: { subtotal: 0, total: 0 } })));
router.get('/projects/:projectId/exclusions', (req, res) => res.json(ok('/projects/:projectId/exclusions', 'Return exclusions and clarifications.', { projectId: req.params.projectId, exclusions: [] })));
router.get('/projects/:projectId/risks', (req, res) => res.json(ok('/projects/:projectId/risks', 'Return risk matrix.', { projectId: req.params.projectId, risks: [] })));
router.get('/projects/:projectId/review-summary', (req, res) => res.json(ok('/projects/:projectId/review-summary', 'Return lead-estimator review checklist, blockers, pricing warnings, and internal summary.', { projectId: req.params.projectId, blockers: [], warnings: [] })));
router.get('/projects/:projectId/outputs', (req, res) => res.json(ok('/projects/:projectId/outputs', 'Return artifact links, timestamps, package versions, and approval status.', { projectId: req.params.projectId, outputs: [] })));
app.use('/api/estimator', router);

const dashDist = path.join(process.cwd(), 'dashboard', 'dist');
app.use(express.static(dashDist));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: { message: 'Not Found', code: 'NOT_FOUND' } });
  res.sendFile(path.join(dashDist, 'index.html'));
});
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: { message: error instanceof Error ? error.message : 'Internal Server Error', code: 'INTERNAL_SERVER_ERROR' } });
});
app.listen(port, () => console.log(`Backend listening on port ${port}`));
