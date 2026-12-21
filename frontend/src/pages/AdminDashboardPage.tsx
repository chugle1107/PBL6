import React from 'react';
import { useLocation, useOutletContext } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';
import { can } from '../auth/session';
import { AiMonitorSection } from '../components/admin/AiMonitorSection';
import { AuditSection } from '../components/admin/AuditSection';
import { ContentSection } from '../components/admin/ContentSection';
import { MatchesSection } from '../components/admin/MatchesSection';
import { OverviewSection } from '../components/admin/OverviewSection';
import { RolesSection } from '../components/admin/RolesSection';
import { UsersSection } from '../components/admin/UsersSection';
import { EmptyState } from '../components/ui/EmptyState';
import type { AdminOutletContext } from '../components/layout/AdminLayout';

/** Each section and the permission it needs; the overview needs only the console itself. */
const SECTIONS: { path: string; permission: string; render: (ctx: AdminOutletContext) => React.ReactNode }[] = [
  { path: '/admin/users', permission: 'ADMIN_USER_VIEW', render: (ctx) => <UsersSection {...ctx} /> },
  { path: '/admin/ai-monitor', permission: 'ADMIN_AI_VIEW', render: (ctx) => <AiMonitorSection {...ctx} /> },
  { path: '/admin/matches', permission: 'ADMIN_MATCH_VIEW', render: (ctx) => <MatchesSection {...ctx} /> },
  { path: '/admin/content', permission: 'ADMIN_CONTENT_VIEW', render: (ctx) => <ContentSection {...ctx} /> },
  { path: '/admin/audit', permission: 'ADMIN_AUDIT_VIEW', render: () => <AuditSection /> },
  { path: '/admin/roles', permission: 'ADMIN_ROLE_MANAGE', render: () => <RolesSection /> },
];

/**
 * The admin area. The route picks the section; each section loads and manages its own list. The
 * system numbers come from the layout, which also shows them as marks in the nav. A section the role
 * does not allow says so instead of showing a list that would only fail to load.
 */
export const AdminDashboardPage: React.FC = () => {
  const { pathname } = useLocation();
  const ctx = useOutletContext<AdminOutletContext>();

  const section = SECTIONS.find((s) => pathname.startsWith(s.path));
  if (!section) return <OverviewSection {...ctx} />;
  if (!can(section.permission)) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="Vai trò của bạn không mở được mục này"
        description="Nhờ người quản lý vai trò bật quyền cho bạn nếu cần dùng."
        action={{ label: 'Về tổng quan', to: '/admin' }}
      />
    );
  }
  return <>{section.render(ctx)}</>;
};
