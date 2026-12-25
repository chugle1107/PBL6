import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Film } from 'lucide-react';
import { getUserOverview, listRoles } from '../../api/admin';
import { can } from '../../auth/session';
import type { RoleInfo, UserAccount, UserOverview } from '../../types/admin';
import { AuditFeed } from './AuditFeed';
import { matchThumbnail } from './MatchDrawer';
import { AvatarImage } from '../ui/AvatarImage';
import { Drawer, DrawerSection, FigureRow, LoadError, MatchStatusBadge, Pill, TextAction } from './adminUi';
import { formatDate, formatDateTime, getLevelLabel, loadErrorText, numberFormat, timeAgo } from './adminFormat';

const GENDER: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' };

interface UserDrawerProps {
  user: UserAccount;
  self: boolean;
  busy: boolean;
  onClose: () => void;
  onLock: (u: UserAccount) => void;
  onUnlock: (u: UserAccount) => void;
  /** Asks to give the account another role; the parent confirms and saves. */
  onChangeRole: (u: UserAccount, role: RoleInfo) => void;
}

/** One account: what they made, how their analyses went, and what admins did to it before. */
export const UserDrawer: React.FC<UserDrawerProps> = ({ user: u, self, busy, onClose, onLock, onUnlock, onChangeRole }) => {
  const [data, setData] = useState<UserOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mayManageRoles = can('ADMIN_ROLE_MANAGE');
  const [roles, setRoles] = useState<RoleInfo[] | null>(null);
  const [role, setRole] = useState(u.role);

  useEffect(() => setRole(u.role), [u.id, u.role]);
  useEffect(() => {
    if (mayManageRoles) listRoles().then(setRoles).catch(() => setRoles([]));
  }, [mayManageRoles]);

  const load = async () => {
    try {
      setData(await getUserOverview(u.id));
      setError(null);
    } catch (err) {
      setError(loadErrorText(err, 'thông tin tài khoản'));
    }
  };

  useEffect(() => {
    load();
  }, [u.id, u.status, u.role]);

  const locked = u.status === 'LOCKED';
  const fmt = (n?: number) => (data && n !== undefined ? numberFormat.format(n) : '–');

  const facts: { label: string; value: React.ReactNode }[] = [
    { label: 'Tham gia', value: formatDate(u.createdAt) },
    {
      label: 'Hoạt động gần nhất',
      value: data ? (data.lastActiveAt ? <span title={formatDateTime(data.lastActiveAt)}>{timeAgo(data.lastActiveAt)}</span> : 'Chưa đăng nhập') : '–',
    },
    { label: 'Trình độ', value: getLevelLabel(u.badmintonLevel) },
    {
      label: 'Tuổi và giới tính',
      value: [u.age ? `${u.age} tuổi` : null, u.gender ? GENDER[u.gender] ?? u.gender : null].filter(Boolean).join(', ') || 'Chưa khai báo',
    },
  ];

  return (
    <Drawer
      labelledBy="admin-user-drawer"
      onClose={onClose}
      title={
        <span className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-full overflow-hidden bg-pitch-soft text-pitch-deep flex items-center justify-center text-sm font-semibold shrink-0">
            <AvatarImage src={u.avatarUrl} fallback={(u.fullName || u.email || '?').charAt(0).toUpperCase()} />
          </span>
          <span className="min-w-0">
            <span className="block truncate">{u.fullName || 'Chưa đặt tên'}</span>
            <span className="block text-sm font-normal text-ink/65 truncate">{u.email}</span>
          </span>
        </span>
      }
      footer={
        !can('ADMIN_USER_LOCK') ? undefined : self ? (
          <span className="text-sm text-ink/60">Đây là tài khoản của bạn, không tự khóa được.</span>
        ) : locked ? (
          <TextAction primary busy={busy} onClick={() => onUnlock(u)}>
            Mở khóa tài khoản
          </TextAction>
        ) : (
          <TextAction busy={busy} onClick={() => onLock(u)} className="hover:!border-loss hover:!text-loss">
            Khóa tài khoản
          </TextAction>
        )
      }
    >
      <div className="flex flex-wrap gap-2">
        {locked ? <Pill tone="loss">Đã khóa</Pill> : u.status === 'UNVERIFIED' ? <Pill tone="neutral">Chưa xác minh</Pill> : <Pill tone="pitch">Hoạt động</Pill>}
        <Pill tone={u.role === 'ROLE_ADMIN' ? 'info' : 'neutral'}>{u.roleName || (u.role === 'ROLE_ADMIN' ? 'Quản trị viên' : 'Người dùng')}</Pill>
      </div>

      {mayManageRoles && (
        <DrawerSection title="Vai trò">
          {self ? (
            <p className="text-sm text-ink/65">Bạn không tự đổi vai trò của mình được.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                disabled={!roles || busy}
                aria-label="Vai trò của tài khoản"
                className="h-9 min-w-[14rem] rounded-md border border-ink/15 bg-sheet px-3 text-sm text-ink focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20"
              >
                {(roles ?? []).map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
                {!roles && <option value={u.role}>{u.roleName || u.role}</option>}
              </select>
              <TextAction
                primary
                busy={busy}
                disabled={role === u.role || !roles}
                onClick={() => {
                  const next = roles?.find((r) => r.code === role);
                  if (next) onChangeRole(u, next);
                }}
              >
                Đổi vai trò
              </TextAction>
              {roles && (
                <p className="w-full text-xs text-ink/60">
                  {roles.find((r) => r.code === role)?.description || 'Vai trò này chưa có mô tả.'}
                </p>
              )}
            </div>
          )}
        </DrawerSection>
      )}

      {error && <LoadError message={error} onRetry={load} />}

      <div className="space-y-3">
        <FigureRow
          items={[
            { label: 'Trận đã tạo', value: fmt(data?.matches) },
            { label: 'Phân tích xong', value: fmt(data?.completedAnalyses) },
            { label: 'Phân tích lỗi', value: fmt(data?.failedAnalyses), tone: data && data.failedAnalyses > 0 ? 'loss' : undefined },
          ]}
        />
        <FigureRow
          items={[
            { label: 'Trận công khai', value: fmt(data?.publishedMatches) },
            { label: 'Video highlight', value: fmt(data?.highlightReels) },
            { label: 'Hỏi Coach', value: fmt(data?.coachQuestions) },
          ]}
        />
      </div>

      <dl className="rounded-lg border border-ink/10 bg-sheet divide-y divide-ink/5 text-sm">
        {facts.map((f) => (
          <div key={f.label} className="flex gap-3 px-4 py-2.5">
            <dt className="w-40 shrink-0 text-ink/60">{f.label}</dt>
            <dd className="flex-1 min-w-0 text-ink">{f.value}</dd>
          </div>
        ))}
      </dl>

      <DrawerSection
        title="Trận gần đây"
        aside={
          data && data.matches > 0 ? (
            <Link to={`/admin/matches?q=${encodeURIComponent(u.email)}`} className="font-medium text-pitch-deep hover:underline">
              Tìm trong danh sách trận
            </Link>
          ) : undefined
        }
      >
        {!data ? (
          <div className="h-24 rounded-lg bg-ink/[0.05] animate-pulse" aria-busy="true" />
        ) : data.recentMatches.length === 0 ? (
          <p className="text-sm text-ink/65">Chưa tạo trận nào.</p>
        ) : (
          <ul className="rounded-lg border border-ink/10 bg-sheet divide-y divide-ink/5">
            {data.recentMatches.map((m) => {
              const thumb = matchThumbnail(m);
              return (
                <li key={m.id}>
                  <Link to={`/admin/matches?open=${m.id}`} className="group flex items-center gap-3 px-3 py-2.5 hover:bg-ground/60">
                    <span className="relative w-16 aspect-video rounded overflow-hidden bg-ink/[0.07] shrink-0">
                      {thumb ? <img src={thumb} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Film className="absolute inset-0 m-auto w-4 h-4 text-ink/30" aria-hidden />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-ink truncate">
                        {m.playerAName} gặp {m.playerBName}
                      </span>
                      <span className="block text-xs text-ink/60">{formatDate(m.matchDate)}</span>
                    </span>
                    <MatchStatusBadge status={m.status} deletedAt={m.deletedAt} analysisStatus={m.analysisStatus} />
                    <ChevronRight className="w-4 h-4 text-ink/35 group-hover:text-pitch-deep shrink-0" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </DrawerSection>

      <DrawerSection title="Lịch sử quản trị">
        {!data ? null : data.adminHistory.length === 0 ? (
          <p className="text-sm text-ink/65">Chưa có quản trị viên nào thao tác trên tài khoản này.</p>
        ) : (
          <div className="rounded-lg border border-ink/10 bg-sheet p-4">
            <AuditFeed entries={data.adminHistory} linkTargets={false} />
          </div>
        )}
      </DrawerSection>
    </Drawer>
  );
};
