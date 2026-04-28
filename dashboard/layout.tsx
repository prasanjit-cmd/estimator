import React, { type ReactNode } from 'react';
import { tokens } from './components/ui';

const navItems = [
  { href: '/estimator/projects', label: 'Estimate Projects' },
  { href: '/estimator/projects/:projectId', label: 'Estimate Detail' },
  { href: '/estimator/projects/:projectId/documents', label: 'Documents & Extraction' },
  { href: '/estimator/projects/:projectId/assumptions', label: 'Assumptions & Questions' },
  { href: '/estimator/projects/:projectId/takeoff', label: 'Takeoff Register' },
  { href: '/estimator/projects/:projectId/pricing', label: 'Pricing' },
  { href: '/estimator/projects/:projectId/exclusions-risks', label: 'Exclusions & Risks' },
  { href: '/estimator/projects/:projectId/review', label: 'Lead Review & Outputs' },
];

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  return (
    <div style={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: '240px 1fr', background: tokens.background, fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif' }}>
      <aside style={{ background: tokens.sidebarBg, borderRight: `1px solid ${tokens.borderDefault}`, padding: 20 }}>
        <div style={{ padding: '8px 10px 20px' }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: tokens.gradient, marginBottom: 14 }} />
          <div style={{ fontSize: 18, fontWeight: 700, color: tokens.textPrimary }}>Mission Control</div>
          <div style={{ color: tokens.textSecondary, fontSize: 14, marginTop: 4 }}>Agent operations</div>
        </div>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {navItems.map((item) => {
            const active = currentPath === item.href || currentPath.startsWith(item.href + '/');
            return (
              <a key={item.href} href={item.href} style={{ display: 'block', padding: '11px 12px', borderRadius: 10, color: active ? tokens.primary : tokens.textSecondary, background: active ? 'rgba(174,0,208,0.08)' : 'transparent', textDecoration: 'none', fontSize: 14, fontWeight: active ? 600 : 400 }}>
                {item.label}
              </a>
            );
          })}
        </nav>
      </aside>
      <main style={{ padding: 0, overflow: 'auto' }}>{children}</main>
    </div>
  );
}
