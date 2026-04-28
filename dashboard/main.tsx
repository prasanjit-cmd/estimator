import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import DashboardLayout from './layout';
import Page0 from './pages/estimate-projects';
import Page1 from './pages/estimate-detail';
import Page2 from './pages/documents-extraction';
import Page3 from './pages/assumptions-questions';
import Page4 from './pages/takeoff-register';
import Page5 from './pages/pricing';
import Page6 from './pages/exclusions-risks';
import Page7 from './pages/lead-review-outputs';

function App() {
  return (
    <BrowserRouter>
      <DashboardLayout>
        <Routes>
          <Route path="/estimator/projects" element={<Page0 />} />
          <Route path="/estimator/projects/:projectId" element={<Page1 />} />
          <Route path="/estimator/projects/:projectId/documents" element={<Page2 />} />
          <Route path="/estimator/projects/:projectId/assumptions" element={<Page3 />} />
          <Route path="/estimator/projects/:projectId/takeoff" element={<Page4 />} />
          <Route path="/estimator/projects/:projectId/pricing" element={<Page5 />} />
          <Route path="/estimator/projects/:projectId/exclusions-risks" element={<Page6 />} />
          <Route path="/estimator/projects/:projectId/review" element={<Page7 />} />
          <Route path="*" element={<Navigate to="/estimator/projects" replace />} />
        </Routes>
      </DashboardLayout>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
