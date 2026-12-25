import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserX } from 'lucide-react';
import { getAdminUser, listUsers, setUserRole, setUserStatus } from '../../api/admin';
import { errorMessage } from '../../api/errors';
import { can, getSessionUser } from '../../auth/session';
import type { RoleInfo, UserAccount } from '../../types/admin';
import type { AdminOutletContext } from '../layout/AdminLayout';
import { AvatarImage } from '../ui/AvatarImage';
import { EmptyState } from '../ui/EmptyState';
import { UserDrawer } from './UserDrawer';
import { toast } from '../ui/toastBus';
import {
  ConfirmDialog,
  ExportButton,
  FilterTabs,
  HideTestToggle,
  LoadError,
  AdminPager,
  Pill,
  SearchBox,
  SectionHeader,
  Sheet,
  SkeletonRows,
  SortHeader,
  type SortState,
  TextAction,
  rowClass,
  tableClass,
  tdClass,
  thClass,
  theadClass,
  useHideTest,
} from './adminUi';
import { usePage } from '../ui/Pagination';
import { EXPORT_LIMIT, PAGE_SIZE, downloadCsv, formatDate, getLevelLabel, loadErrorText } from './adminFormat';
import { useLatestRequest } from '../../hooks/useLatestRequest';

const STATUSES = ['ALL', 'ACTIVE', 'LOCKED'];

/**
 * /admin/users: accounts, with search and lock/unlock. A locked user is signed out on their next request.
 * A row opens the account drawer; ?open=<id> opens it from a link.
 */
export const UsersSection: React.FC<AdminOutletContext> = ({ metrics, refreshMetrics }) => {
  const [params, setParams] = useSearchParams();
  const status = STATUSES.includes(params.get('status') ?? '') ? (params.get('status') as string) : 'ALL';
  const setStatus = (key: string) => setParams(key === 'ALL' ? {} : { status: key }, { replace: true });
  const openId = Number(params.get('open')) || null;
  const setOpen = (id: number | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set('open', String(id));
        else next.delete('open');
        return next;
      },
      { replace: true },
    );

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toLock, setToLock] = useState<UserAccount | null>(null);
  const [reason, setReason] = useState('');
  const [roleChange, setRoleChange] = useState<{ user: UserAccount; role: RoleInfo } | null>(null);
  const mayLock = can('ADMIN_USER_LOCK');
  /** The account in the drawer when it is not on the loaded page (opened from a link). */
  const [opened, setOpened] = useState<UserAccount | null>(null);
  const [sort, setSort] = useState<SortState>(null);
  const [hideTest, setHideTest] = useHideTest();
  const listOptions = { sort: sort?.key, dir: sort?.dir, hideTest };
  const [pageIndex, setPageIndex] = usePage(JSON.stringify([search, status, sort, hideTest]));
  const me = getSessionUser();
  const isSelf = (u: UserAccount) => Boolean(me?.email && u.email?.toLowerCase() === me.email.toLowerCase());
  const startRequest = useLatestRequest();
  const fetchUsers = async (q: string, s: string, pg = pageIndex, showSpinner = true) => {
    const isLatest = startRequest();
    try {
      if (showSpinner) setLoading(true);
      const page = await listUsers(q, s, PAGE_SIZE, listOptions, pg);
      if (!isLatest()) return;
      setUsers(page.data || []);
      setTotal(page.pagination?.totalElements ?? (page.data || []).length);
      setLoadError(null);
    } catch (err) {
      if (isLatest()) setLoadError(loadErrorText(err, 'danh sách người dùng'));
    } finally {
      if (isLatest()) setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => fetchUsers(search, status), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [search, status, sort, hideTest, pageIndex]);  

  const listed = openId ? users.find((x) => x.id === openId) ?? null : null;
  const isListed = Boolean(listed);
  useEffect(() => {
    if (!openId || isListed) return setOpened(null);
    let live = true;
    getAdminUser(openId)
      .then((u) => live && setOpened(u))
      .catch(() => {
        if (!live) return;
        toast.error(`Không mở được tài khoản #${openId}.`);
        setOpen(null);
      });
    return () => {
      live = false;
    };
  }, [openId, isListed]);  
  const drawerUser = listed ?? opened;

  const askLock = (u: UserAccount) => {
    setReason('');
    setToLock(u);
  };

  const changeStatus = async (u: UserAccount, next: 'ACTIVE' | 'LOCKED') => {
    setBusyId(u.id);
    try {
      const updated = await setUserStatus(u.id, next, next === 'LOCKED' ? reason : undefined);
      setOpened((o) => (o && o.id === updated.id ? updated : o));
      const stays = status === 'ALL' || updated.status === status;
      setUsers((prev) => (stays ? prev.map((x) => (x.id === u.id ? updated : x)) : prev.filter((x) => x.id !== u.id)));
      if (!stays) setTotal((t) => t - 1);
      toast.success(next === 'LOCKED' ? `Đã khóa tài khoản ${u.email}.` : `Đã mở khóa tài khoản ${u.email}.`);
      setToLock(null);
      refreshMetrics();
    } catch (err) {
      toast.error(errorMessage(err, 'Không đổi được trạng thái tài khoản.'));
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = async () => {
    try {
      const page = await listUsers(search, status, EXPORT_LIMIT, listOptions);
      const rows = page.data || [];
      downloadCsv(
        'nguoi-dung',
        ['ID', 'Họ tên', 'Email', 'Vai trò', 'Trình độ', 'Trạng thái', 'Ngày tham gia'],
        rows.map((u) => [
          u.id,
          u.fullName,
          u.email,
          u.roleName || u.role,
          getLevelLabel(u.badmintonLevel),
          u.status === 'LOCKED' ? 'Đã khóa' : u.status === 'UNVERIFIED' ? 'Chưa xác minh email' : 'Hoạt động',
          u.createdAt,
        ]),
      );
      const total = page.pagination?.totalElements ?? rows.length;
      toast.success(total > rows.length ? `Đã xuất ${rows.length}/${total} tài khoản (tối đa ${EXPORT_LIMIT}).` : `Đã xuất ${rows.length} tài khoản.`);
    } catch (err) {
      toast.error(errorMessage(err, 'Không xuất được danh sách người dùng.'));
    }
  };

  const changeRole = async () => {
    if (!roleChange) return;
    const { user: u, role } = roleChange;
    setBusyId(u.id);
    try {
      const updated = await setUserRole(u.id, role.code);
      setOpened((o) => (o && o.id === updated.id ? updated : o));
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)));
      toast.success(`${u.fullName || u.email} giờ là ${role.name}.`);
      setRoleChange(null);
    } catch (err) {
      toast.error(errorMessage(err, 'Không đổi được vai trò.'));
    } finally {
      setBusyId(null);
    }
  };

  // The dashboard figures cover every account; with a search or without test accounts only the open list's own total is known.
  const tabs = [
    { key: 'ALL', label: 'Tất cả', count: metrics?.totalUsers },
    { key: 'ACTIVE', label: 'Đang hoạt động', count: metrics?.activeUsers },
    { key: 'LOCKED', label: 'Đã khóa', count: metrics?.lockedUsers },
  ].map((tab) => (hideTest || search ? { ...tab, count: tab.key === status && !loading ? total : undefined } : tab));

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Người dùng"
        description="Tìm tài khoản và khóa khi cần. Người bị khóa bị đăng xuất ngay ở lần thao tác kế tiếp."
        actions={
          <>
            <HideTestToggle value={hideTest} onChange={setHideTest} />
            <ExportButton onExport={exportCsv} />
          </>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10">
        <FilterTabs tabs={tabs} value={status} onChange={setStatus} label="Lọc người dùng theo trạng thái" bordered={false} />
        <SearchBox value={search} onChange={setSearch} label="Tìm người dùng" placeholder="Tìm theo tên hoặc email" />
      </div>

      {loadError && <LoadError message={loadError} onRetry={() => fetchUsers(search, status)} />}

      <Sheet className="overflow-hidden">
        {loading ? (
          <SkeletonRows />
        ) : !loadError && users.length === 0 ? (
          <EmptyState
            compact
            icon={UserX}
            title={search ? `Không tìm thấy ai khớp với "${search}"` : 'Không có tài khoản nào ở mục này'}
            description={hideTest ? 'Đang ẩn tài khoản test, nên kết quả có thể nằm trong số đó.' : undefined}
            action={
              hideTest
                ? { label: 'Hiện cả tài khoản test', onClick: () => setHideTest(false) }
                : search
                  ? { label: 'Xóa từ khóa', onClick: () => setSearch('') }
                  : undefined
            }
          />
        ) : (
          <div className="relative overflow-x-auto">
            <table className={tableClass}>
              <thead className={theadClass}>
                <tr>
                  <SortHeader label="Người dùng" sortKey="name" sort={sort} onSort={setSort} />
                  <th className={thClass}>Vai trò</th>
                  <th className={`${thClass} hidden xl:table-cell`}>Trình độ</th>
                  <SortHeader label="Tham gia" sortKey="createdAt" sort={sort} onSort={setSort} />
                  <th className={thClass}>Trạng thái</th>
                  <th className={`${thClass} text-right`}>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const locked = u.status === 'LOCKED';
                  const self = isSelf(u);
                  const admin = u.role === 'ROLE_ADMIN';
                  return (
                    <tr
                      key={u.id}
                      className={`${rowClass} cursor-pointer ${openId === u.id ? '!bg-pitch-soft/60' : ''}`}
                      onClick={(e) => {
                        if (!(e.target as HTMLElement).closest('button, a')) setOpen(u.id);
                      }}
                    >
                      <td className={tdClass}>
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-full overflow-hidden bg-pitch-soft text-pitch-deep flex items-center justify-center text-xs font-semibold shrink-0">
                            <AvatarImage src={u.avatarUrl} fallback={(u.fullName || u.email || '?').charAt(0).toUpperCase()} />
                          </span>
                          {/* The name opens the drawer by keyboard as well; the row does it by mouse. */}
                          <button type="button" onClick={() => setOpen(u.id)} className="min-w-0 text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pitch/40">
                            <span className="block font-medium text-ink truncate">
                              {u.fullName || 'Chưa đặt tên'}
                              {self && <span className="ml-1.5 text-xs font-normal text-ink/60">(bạn)</span>}
                            </span>
                            <span className="block text-xs text-ink/60 truncate">{u.email}</span>
                          </button>
                        </div>
                      </td>
                      <td className={`${tdClass} whitespace-nowrap`}>
                        {admin ? <Pill tone="info">{u.roleName || 'Quản trị viên'}</Pill> : <span className="text-ink/70">{u.roleName || 'Người dùng'}</span>}
                      </td>
                      <td className={`${tdClass} hidden xl:table-cell whitespace-nowrap text-ink/70`}>{getLevelLabel(u.badmintonLevel)}</td>
                      <td className={`${tdClass} whitespace-nowrap text-ink/70 tabular-nums`}>{formatDate(u.createdAt)}</td>
                      <td className={tdClass}>
                        {locked ? <Pill tone="loss">Đã khóa</Pill> : u.status === 'UNVERIFIED' ? <Pill tone="neutral">Chưa xác minh</Pill> : <Pill tone="pitch">Hoạt động</Pill>}
                      </td>
                      <td className={`${tdClass} text-right whitespace-nowrap`}>
                        {!mayLock ? null : self ? (
                          <span className="text-xs text-ink/50">Không tự khóa được</span>
                        ) : locked ? (
                          <TextAction busy={busyId === u.id} onClick={() => changeStatus(u, 'ACTIVE')}>
                            Mở khóa
                          </TextAction>
                        ) : (
                          <TextAction
                            busy={busyId === u.id}
                            onClick={() => askLock(u)}
                            className="hover:!border-loss hover:!text-loss"
                          >
                            Khóa
                          </TextAction>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!loading && <AdminPager page={pageIndex} total={total} onChange={setPageIndex} />}
      </Sheet>

      {drawerUser && (
        <UserDrawer
          user={drawerUser}
          self={isSelf(drawerUser)}
          busy={busyId === drawerUser.id}
          onClose={() => setOpen(null)}
          onLock={askLock}
          onUnlock={(u) => changeStatus(u, 'ACTIVE')}
          onChangeRole={(u, role) => setRoleChange({ user: u, role })}
        />
      )}

      {roleChange && (
        <ConfirmDialog
          title="Đổi vai trò tài khoản này?"
          confirmLabel="Đổi vai trò"
          busyLabel="Đang đổi…"
          danger={roleChange.role.code === 'ROLE_ADMIN'}
          busy={busyId === roleChange.user.id}
          onConfirm={changeRole}
          onCancel={() => setRoleChange(null)}
        >
          <strong className="text-ink">{roleChange.user.fullName || roleChange.user.email}</strong> sẽ chuyển từ{' '}
          {roleChange.user.roleName || roleChange.user.role} sang <strong className="text-ink">{roleChange.role.name}</strong>. Quyền mới
          có hiệu lực ngay ở thao tác kế tiếp của họ.
          {roleChange.role.code === 'ROLE_ADMIN' && ' Quản trị viên có mọi quyền, kể cả đổi vai trò của người khác.'}
        </ConfirmDialog>
      )}

      {toLock && (
        <ConfirmDialog
          title="Khóa tài khoản này?"
          confirmLabel="Khóa tài khoản"
          busyLabel="Đang khóa…"
          danger
          busy={busyId === toLock.id}
          onConfirm={() => changeStatus(toLock, 'LOCKED')}
          onCancel={() => setToLock(null)}
        >
          <strong className="text-ink">{toLock.fullName || toLock.email}</strong> sẽ bị đăng xuất và không đăng nhập lại được cho đến khi
          bạn mở khóa. Trận và báo cáo của họ vẫn được giữ nguyên.
          <label className="block mt-4">
            <span className="block text-sm font-medium text-ink">Lý do khóa</span>
            <span className="block text-xs text-ink/55 mb-1.5">Chỉ quản trị viên thấy, ghi vào nhật ký. Không bắt buộc.</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 500))}
              rows={3}
              placeholder="Ví dụ: đăng video không phải cầu lông"
              className="w-full rounded-md border border-ink/15 bg-sheet px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20 resize-none"
            />
          </label>
        </ConfirmDialog>
      )}
    </div>
  );
};
