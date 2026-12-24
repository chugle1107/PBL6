import apiClient from './client';
import type {
  AdminAnalysis,
  AdminHighlight,
  AdminSharedNotes,
  AdminSharedReport,
  AdminTrends,
  AuditEntry,
  DashboardMetrics,
  MatchActivity,
  PermissionInfo,
  RoleInfo,
  SystemHealth,
  UserAccount,
  UserOverview,
} from '../types/admin';
import type { Match, Paged } from '../types/match';

/** Admin APIs: overview numbers, every match, user accounts and the AI analysis monitor. */

export const getDashboardMetrics = async () => (await apiClient.get<DashboardMetrics>('/admin/dashboard')).data;

/** Workers listening, work waiting, analysis speed and storage. */
export const getSystemHealth = async () => (await apiClient.get<SystemHealth>('/admin/dashboard/system')).data;

export const getTrends = async (days: number) =>
  (await apiClient.get<AdminTrends>('/admin/dashboard/trends', { params: { days } })).data;

/** targetType: ALL, MATCH, USER, ANALYSIS, REPORT or HIGHLIGHT. */
export const listAuditLog = async (targetType: string, size: number, page = 0) =>
  (await apiClient.get<Paged<AuditEntry>>('/admin/audit-log', { params: { targetType, page, size } })).data;

/** How an admin list is ordered and whether test accounts are left out. sort is a column key the server knows. */
export interface ListOptions {
  sort?: string;
  dir?: 'asc' | 'desc';
  hideTest?: boolean;
}

const listParams = (size: number, search: string, { sort, dir, hideTest }: ListOptions, page = 0) => {
  const params: Record<string, string | number | boolean> = { page, size };
  if (search.trim()) params.search = search.trim();
  if (sort) {
    params.sort = sort;
    params.dir = dir ?? 'desc';
  }
  if (hideTest) params.hideTest = true;
  return params;
};

/** status: 'ALL', a match status, or 'DELETED' for the recycle bin. */
export const listAdminMatches = async (status: string, size: number, search = '', options: ListOptions = {}, page = 0) => {
  const params = listParams(size, search, options, page);
  if (status === 'DELETED') {
    params.status = 'DELETED';
    params.includeDeleted = true;
  } else if (status !== 'ALL') {
    params.status = status;
  }
  return (await apiClient.get<Paged<Match>>('/admin/matches', { params })).data;
};

export const getAdminMatch = async (id: number) => (await apiClient.get<Match>(`/admin/matches/${id}`)).data;

export const getMatchActivity = async (id: number) => (await apiClient.get<MatchActivity>(`/admin/matches/${id}/activity`)).data;

export const publishMatch = async (id: number) => (await apiClient.post<Match>(`/admin/matches/${id}/publish`)).data;

export const unpublishMatch = async (id: number) => (await apiClient.post<Match>(`/admin/matches/${id}/unpublish`)).data;

export const deleteMatchAsAdmin = async (id: number) => {
  await apiClient.delete(`/admin/matches/${id}`);
};

export const restoreMatch = async (id: number) => {
  await apiClient.post(`/admin/matches/${id}/restore`);
};

export const listUsers = async (search: string, status: string, size: number, options: ListOptions = {}, page = 0) => {
  const params = listParams(size, search, options, page);
  if (status !== 'ALL') params.status = status;
  return (await apiClient.get<Paged<UserAccount>>('/admin/users', { params })).data;
};

/** reason goes to the admin log only; the user never sees it. */
export const setUserStatus = async (id: number, status: 'ACTIVE' | 'LOCKED', reason?: string) =>
  (await apiClient.put<UserAccount>(`/admin/users/${id}/status`, { status, reason: reason?.trim() || undefined })).data;

export const getAdminUser = async (id: number) => (await apiClient.get<UserAccount>(`/admin/users/${id}`)).data;

export const getUserOverview = async (id: number) => (await apiClient.get<UserOverview>(`/admin/users/${id}/overview`)).data;

/** currentOnly: only runs whose result the match still uses, not ones replaced since. */
export const listAnalyses = async (status: string, size: number, page = 0, currentOnly = false) => {
  const params: Record<string, string | number | boolean> = { page, size };
  if (currentOnly) params.currentOnly = true;
  if (status !== 'ALL') params.status = status;
  return (await apiClient.get<Paged<AdminAnalysis>>('/admin/ai-analyses', { params })).data;
};

export const retryAnalysisAsAdmin = async (id: number) =>
  (await apiClient.post<{ analysisId: number; message?: string }>(`/admin/ai-analyses/${id}/retry`)).data;

export const cancelAnalysisAsAdmin = async (id: number) => {
  await apiClient.post(`/admin/ai-analyses/${id}/cancel`);
};

/** Scouting reports that are open to anyone with the link. */
export const listSharedReports = async (size: number, page = 0) =>
  (await apiClient.get<Paged<AdminSharedReport>>('/admin/content/shared-reports', { params: { page, size } })).data;

/** Turns the link off; the report stays with its owner. */
export const revokeSharedReport = async (id: number) => {
  await apiClient.post(`/admin/content/shared-reports/${id}/revoke`);
};

/** Match notes that are open to anyone with the link. */
export const listSharedNotes = async (size: number, page = 0) =>
  (await apiClient.get<Paged<AdminSharedNotes>>('/admin/content/shared-notes', { params: { page, size } })).data;

/** Turns the link off; the notes stay with their author. */
export const revokeSharedNotes = async (id: number) => {
  await apiClient.post(`/admin/content/shared-notes/${id}/revoke`);
};

/** status: ALL, ACTIVE (queued or rendering), COMPLETED or FAILED. */
export const listAdminHighlights = async (status: string, size: number, page = 0) =>
  (await apiClient.get<Paged<AdminHighlight>>('/admin/content/highlights', { params: { status, page, size } })).data;

export const deleteHighlightAsAdmin = async (id: number) => {
  await apiClient.delete(`/admin/content/highlights/${id}`);
};

/** Roles with their permissions and how many accounts hold each. */
export const listRoles = async () => (await apiClient.get<RoleInfo[]>('/admin/roles')).data;

/** Every permission a role can be given, in display order. */
export const listPermissions = async () => (await apiClient.get<PermissionInfo[]>('/admin/roles/permissions')).data;

export interface RoleInput {
  name: string;
  description?: string;
  permissions: string[];
}

export const createRole = async (input: RoleInput) => (await apiClient.post<RoleInfo>('/admin/roles', input)).data;

export const updateRole = async (code: string, input: RoleInput) => (await apiClient.put<RoleInfo>(`/admin/roles/${code}`, input)).data;

export const deleteRole = async (code: string) => {
  await apiClient.delete(`/admin/roles/${code}`);
};

export const setUserRole = async (id: number, role: string) =>
  (await apiClient.put<UserAccount>(`/admin/users/${id}/role`, { role })).data;
