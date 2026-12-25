import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExternalLink, Film, Inbox, RotateCcw, Trash2, Youtube } from 'lucide-react';
import { deleteMatchAsAdmin, getAdminMatch, listAdminMatches, publishMatch, restoreMatch, unpublishMatch } from '../../api/admin';
import { errorMessage } from '../../api/errors';
import { can } from '../../auth/session';
import type { Match } from '../../types/match';
import type { AdminOutletContext } from '../layout/AdminLayout';
import { EmptyState } from '../ui/EmptyState';
import { MatchDrawer, matchThumbnail, playerColors } from './MatchDrawer';
import { toast } from '../ui/toastBus';
import {
  ConfirmDialog,
  ExportButton,
  FilterTabs,
  HideTestToggle,
  IconAction,
  LoadError,
  AdminPager,
  MatchStatusBadge,
  SearchBox,
  Sheet,
  SectionHeader,
  SkeletonRows,
  SortHeader,
  analysisFailed,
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
import { EXPORT_LIMIT, PAGE_SIZE, downloadCsv, formatDate, formatDuration, loadErrorText, numberFormat } from './adminFormat';
import { useLatestRequest } from '../../hooks/useLatestRequest';

const STATUSES = ['ALL', 'ANALYZED', 'PUBLISHED', 'ANALYZING', 'READY', 'DRAFT', 'DELETED'];

const players = (m: Match) => `${m.playerAName} gặp ${m.playerBName}`;

const STATUS_TEXT: Record<string, string> = {
  DRAFT: 'Chưa có video',
  READY: 'Chưa phân tích',
  ANALYZING: 'Đang phân tích',
  ANALYZED: 'Chờ công khai',
  PUBLISHED: 'Công khai',
};

/** next: the match to open once this one is published (the review loop). */
type Pending = { kind: 'publish' | 'delete' | 'unpublish'; match: Match; next?: Match | null };

const PENDING_TEXT: Record<Pending['kind'], { title: string; confirm: string; busy: string; body: string }> = {
  publish: {
    title: 'Công khai trận này?',
    confirm: 'Công khai',
    busy: 'Đang công khai…',
    body: 'sẽ hiện trong thư viện, ai cũng xem được video và kết quả phân tích, kể cả khách chưa đăng nhập.',
  },
  delete: {
    title: 'Chuyển trận vào thùng rác?',
    confirm: 'Chuyển vào thùng rác',
    busy: 'Đang xóa…',
    body: 'sẽ biến mất khỏi danh sách của người tạo và khỏi thư viện. Bạn khôi phục được từ thùng rác.',
  },
  unpublish: {
    title: 'Gỡ trận khỏi thư viện công khai?',
    confirm: 'Gỡ công khai',
    busy: 'Đang gỡ…',
    body: 'sẽ không còn hiện với khách. Người tạo vẫn xem được trận như bình thường.',
  },
};

/**
 * /admin/matches: every match, publishing to the public library, and the recycle bin. A row opens the
 * match drawer; ?open=<id> opens it from a link (the admin log, the user drawer).
 */
export const MatchesSection: React.FC<AdminOutletContext> = ({ metrics, refreshMetrics }) => {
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

  const [matches, setMatches] = useState<Match[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [search, setSearch] = useState(() => params.get('q') ?? '');
  /** The match in the drawer when it is not on the loaded page (opened from a link). */
  const [opened, setOpened] = useState<Match | null>(null);
  const [sort, setSort] = useState<SortState>(null);
  const mayPublish = can('ADMIN_MATCH_PUBLISH');
  const mayDelete = can('ADMIN_MATCH_DELETE');
  const [hideTest, setHideTest] = useHideTest();
  const listOptions = { sort: sort?.key, dir: sort?.dir, hideTest };
  const [pageIndex, setPageIndex] = usePage(JSON.stringify([status, search, sort, hideTest]));
  const startRequest = useLatestRequest();
  const fetchMatches = async (s: string, pg = pageIndex, showSpinner = true, q = search) => {
    const isLatest = startRequest();
    try {
      if (showSpinner) setLoading(true);
      const page = await listAdminMatches(s, PAGE_SIZE, q, listOptions, pg);
      if (!isLatest()) return;
      setMatches(page.data || []);
      setTotal(page.pagination?.totalElements ?? (page.data || []).length);
      setLoadError(null);
    } catch (err) {
      if (isLatest()) setLoadError(loadErrorText(err, 'danh sách trận'));
    } finally {
      if (isLatest()) setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => fetchMatches(status, pageIndex, true, search), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [status, search, sort, hideTest, pageIndex]);  

  // A drawer opened from a link fetches its match when the list does not hold it.
  const listed = openId ? matches.find((x) => x.id === openId) ?? null : null;
  const isListed = Boolean(listed);
  useEffect(() => {
    if (!openId || isListed) return setOpened(null);
    let live = true;
    getAdminMatch(openId)
      .then((mt) => live && setOpened(mt))
      .catch(() => {
        if (!live) return;
        toast.error(`Không mở được trận #${openId}.`);
        setOpen(null);
      });
    return () => {
      live = false;
    };
  }, [openId, isListed]);  
  const drawerMatch = listed ?? opened;

  // Previous and next in the drawer follow the list as loaded; a match opened from a link stands alone.
  const index = listed ? matches.indexOf(listed) : -1;
  const prevMatch = index > 0 ? matches[index - 1] : null;
  const nextMatch = index >= 0 ? matches[index + 1] ?? null : null;

  /** A row whose state changed leaves a tab it no longer belongs to. */
  const replaceOrDrop = (updated: Match) => {
    setOpened((o) => (o && o.id === updated.id ? updated : o));
    const stays = status === 'ALL' || updated.status === status;
    setMatches((prev) => (stays ? prev.map((x) => (x.id === updated.id ? updated : x)) : prev.filter((x) => x.id !== updated.id)));
    if (!stays) setTotal((t) => t - 1);
  };

  const publish = async (match: Match) => {
    setBusyId(match.id);
    try {
      replaceOrDrop(await publishMatch(match.id));
      toast.success(`Đã công khai ${players(match)}.`);
      refreshMetrics();
      return true;
    } catch (err) {
      toast.error(errorMessage(err, 'Không công khai được trận.'));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const askPublish = (match: Match) => setPending({ kind: 'publish', match });
  /** The review loop: publish, then straight on to the next match in the list. */
  const askPublishAndNext = (match: Match) => setPending({ kind: 'publish', match, next: nextMatch });

  const exportCsv = async () => {
    try {
      const page = await listAdminMatches(status, EXPORT_LIMIT, search, listOptions);
      const rows = page.data || [];
      downloadCsv(
        'tran-dau',
        ['ID', 'Người chơi A', 'Người chơi B', 'Tiêu đề', 'Ngày thi đấu', 'Người tạo', 'Email người tạo', 'Trạng thái', 'Nguồn video', 'Độ dài (giây)', 'Pha cầu', 'Cú đánh', 'Ngày tạo'],
        rows.map((m) => [
          m.id,
          m.playerAName,
          m.playerBName,
          m.title,
          m.matchDate,
          m.ownerName,
          m.ownerEmail,
          m.deletedAt ? 'Thùng rác' : analysisFailed(m) ? 'Phân tích lỗi' : STATUS_TEXT[m.status] ?? m.status,
          m.youtubeVideoId ? 'YouTube' : m.durationSeconds ? 'Tải lên' : '',
          m.durationSeconds ? Math.round(m.durationSeconds) : '',
          m.totalRallies ?? '',
          m.totalStrokes ?? '',
          m.createdAt,
        ]),
      );
      const total = page.pagination?.totalElements ?? rows.length;
      toast.success(total > rows.length ? `Đã xuất ${rows.length}/${total} trận (tối đa ${EXPORT_LIMIT}).` : `Đã xuất ${rows.length} trận.`);
    } catch (err) {
      toast.error(errorMessage(err, 'Không xuất được danh sách trận.'));
    }
  };

  const confirmPending = async () => {
    if (!pending) return;
    const { kind, match, next } = pending;
    if (kind === 'publish') {
      const published = await publish(match);
      setPending(null);
      if (published && next) setOpen(next.id);
      return;
    }
    setBusyId(match.id);
    try {
      if (kind === 'unpublish') {
        replaceOrDrop(await unpublishMatch(match.id));
        toast.success(`Đã gỡ ${players(match)} khỏi thư viện công khai.`);
      } else {
        await deleteMatchAsAdmin(match.id);
        setMatches((prev) => prev.filter((x) => x.id !== match.id));
        setTotal((t) => t - 1);
        if (openId === match.id) setOpen(null);
        toast.success(`Đã chuyển ${players(match)} vào thùng rác.`);
      }
      setPending(null);
      refreshMetrics();
    } catch (err) {
      toast.error(errorMessage(err, kind === 'unpublish' ? 'Không gỡ công khai được.' : 'Không xóa được trận.'));
    } finally {
      setBusyId(null);
    }
  };

  const restore = async (match: Match) => {
    setBusyId(match.id);
    try {
      await restoreMatch(match.id);
      setMatches((prev) => prev.filter((x) => x.id !== match.id));
      setTotal((t) => t - 1);
      if (openId === match.id) setOpen(null);
      toast.success(`Đã khôi phục ${players(match)}.`);
      refreshMetrics();
    } catch (err) {
      toast.error(errorMessage(err, 'Không khôi phục được trận.'));
    } finally {
      setBusyId(null);
    }
  };

  const b = metrics?.matchStatusBreakdown ?? {};
  // The dashboard figures cover every account; with a search or without test accounts only the open list's own total is known.
  const tabs = [
    { key: 'ALL', label: 'Tất cả', count: metrics?.totalMatches },
    { key: 'ANALYZED', label: 'Chờ công khai', count: metrics?.analyzedMatches },
    { key: 'PUBLISHED', label: 'Công khai', count: metrics?.publishedMatches },
    { key: 'ANALYZING', label: 'Đang phân tích', count: b.ANALYZING },
    { key: 'READY', label: 'Chưa phân tích', count: b.READY },
    { key: 'DRAFT', label: 'Chưa có video', count: metrics?.draftMatches },
    { key: 'DELETED', label: 'Thùng rác', count: metrics?.deletedMatches },
  ].map((tab) => (hideTest || search ? { ...tab, count: tab.key === status && !loading ? total : undefined } : tab));

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Trận đấu"
        description="Trận của mọi người dùng. Công khai một trận để khách xem được trên thư viện; trận bị xóa nằm trong thùng rác và khôi phục được."
        actions={
          <>
            <HideTestToggle value={hideTest} onChange={setHideTest} />
            <ExportButton onExport={exportCsv} />
          </>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10">
        <FilterTabs tabs={tabs} value={status} onChange={setStatus} label="Lọc trận theo trạng thái" bordered={false} />
        <SearchBox value={search} onChange={setSearch} label="Tìm trận" placeholder="Tên người chơi, tiêu đề hoặc email" />
      </div>

      {loadError && <LoadError message={loadError} onRetry={() => fetchMatches(status)} />}

      <Sheet className="overflow-hidden">
        {loading ? (
          <SkeletonRows />
        ) : !loadError && matches.length === 0 ? (
          <EmptyState
            compact
            icon={Inbox}
            title={
              search
                ? `Không có trận nào khớp với "${search}"`
                : status === 'DELETED'
                  ? 'Thùng rác trống'
                  : status === 'ANALYZED'
                    ? 'Không có trận nào chờ công khai'
                    : 'Không có trận nào ở mục này'
            }
            description={
              hideTest
                ? 'Đang ẩn trận của tài khoản test, nên kết quả có thể nằm trong số đó.'
                : !search && status === 'ALL'
                  ? 'Khi người dùng tạo trận, trận sẽ hiện ở đây.'
                  : undefined
            }
            action={
              hideTest
                ? { label: 'Hiện cả tài khoản test', onClick: () => setHideTest(false) }
                : search
                ? { label: 'Xóa từ khóa', onClick: () => setSearch('') }
                : status !== 'ALL'
                  ? { label: 'Xem tất cả trận', onClick: () => setStatus('ALL') }
                  : undefined
            }
          />
        ) : (
          <div className="relative overflow-x-auto">
            <table className={tableClass}>
              <thead className={theadClass}>
                <tr>
                  <SortHeader label="Trận" sortKey="matchDate" sort={sort} onSort={setSort} />
                  <SortHeader label="Người tạo" sortKey="owner" sort={sort} onSort={setSort} className="hidden 2xl:table-cell" />
                  <th className={thClass}>Video và dữ liệu</th>
                  <th className={thClass}>Trạng thái</th>
                  <th className={`${thClass} text-right`}>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m) => {
                  const deleted = Boolean(m.deletedAt);
                  const busy = busyId === m.id;
                  const published = m.status === 'PUBLISHED';
                  const viewTo = published ? `/public-matches/${m.id}/replay` : `/matches/${m.id}`;
                  const title = m.title && m.title !== players(m) ? m.title : null;
                  const colors = playerColors(m);
                  const thumb = matchThumbnail(m);
                  return (
                    <tr
                      key={m.id}
                      className={`${rowClass} cursor-pointer ${openId === m.id ? '!bg-pitch-soft/60' : ''}`}
                      onClick={(e) => {
                        // Buttons and links in the row do their own thing.
                        if (!(e.target as HTMLElement).closest('button, a')) setOpen(m.id);
                      }}
                    >
                      <td className={`${tdClass} max-w-[22rem]`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="relative w-20 aspect-video rounded overflow-hidden bg-ink/[0.07] shrink-0">
                            {thumb ? (
                              <img src={thumb} alt="" loading="lazy" className="w-full h-full object-cover" />
                            ) : (
                              <Film className="absolute inset-0 m-auto w-5 h-5 text-ink/30" aria-hidden />
                            )}
                          </span>
                          <div className="min-w-0">
                            {/* The name opens the drawer by keyboard as well; the row does it by mouse. */}
                            <button type="button" onClick={() => setOpen(m.id)} className="block text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pitch/40 rounded">
                              <span className="flex items-center gap-2 font-medium text-ink">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${colors.a}`} aria-hidden />
                                <span className="truncate">{m.playerAName}</span>
                              </span>
                              <span className="flex items-center gap-2 font-medium text-ink">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${colors.b}`} aria-hidden />
                                <span className="truncate">{m.playerBName}</span>
                              </span>
                            </button>
                            <span className="block text-xs text-ink/60 truncate mt-0.5">
                              {formatDate(m.matchDate)}
                              {title && <>, {title}</>}
                            </span>
                            {/* Below 2xl the owner column is gone; the owner rides on this line instead. */}
                            <span className="2xl:hidden block text-xs text-ink/55 truncate">{m.ownerName || m.ownerEmail}</span>
                          </div>
                        </div>
                      </td>
                      <td className={`${tdClass} hidden 2xl:table-cell max-w-[13rem]`}>
                        <span className="block text-ink truncate">{m.ownerName || m.ownerEmail || `Người dùng #${m.ownerId}`}</span>
                        {m.ownerName && <span className="block text-xs text-ink/55 truncate">{m.ownerEmail}</span>}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap text-ink/70`}>
                        <span className="flex items-center gap-1.5">
                          {m.youtubeVideoId && <Youtube className="w-4 h-4 text-ink/50" aria-label="YouTube" />}
                          {m.durationSeconds ? formatDuration(m.durationSeconds) : m.status === 'DRAFT' ? 'Chưa có video' : 'Chưa rõ độ dài'}
                        </span>
                        {m.totalRallies ? (
                          <span className="block text-xs text-ink/60 tabular-nums">
                            {m.totalRallies} pha · {numberFormat.format(m.totalStrokes ?? 0)} cú
                          </span>
                        ) : null}
                      </td>
                      <td className={tdClass}>
                        <MatchStatusBadge status={m.status} deletedAt={m.deletedAt} analysisStatus={m.analysisStatus} />
                      </td>
                      <td className={`${tdClass} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1.5">
                          {deleted ? (
                            mayDelete && <TextAction busy={busy} onClick={() => restore(m)}>
                              {!busy && <RotateCcw className="w-3.5 h-3.5" aria-hidden />}
                              Khôi phục
                            </TextAction>
                          ) : (
                            <>
                              {m.status === 'ANALYZED' && mayPublish && (m.totalRallies ? (
                                // Filled only in the "Chờ công khai" queue; in the full list it would drown the page in green.
                                <TextAction primary={status === 'ANALYZED'} busy={busy} onClick={() => askPublish(m)}>
                                  Công khai
                                </TextAction>
                              ) : (
                                <span className="text-xs text-ink/55" title="AI không tìm thấy pha cầu nào, không có gì để công khai">
                                  Không có pha cầu
                                </span>
                              ))}
                              {published && mayPublish && (
                                <TextAction busy={busy} onClick={() => setPending({ kind: 'unpublish', match: m })}>
                                  Gỡ công khai
                                </TextAction>
                              )}
                              <Link
                                to={viewTo}
                                target="_blank"
                                title="Mở trận trong tab mới"
                                aria-label={`Mở ${players(m)} trong tab mới`}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md text-ink/60 hover:text-ink hover:bg-ink/[0.06]"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </Link>
                              {mayDelete && (
                                <IconAction label={`Xóa ${players(m)}`} danger disabled={busy} onClick={() => setPending({ kind: 'delete', match: m })}>
                                  <Trash2 className="w-4 h-4" />
                                </IconAction>
                              )}
                            </>
                          )}
                        </div>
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

      {drawerMatch && (
        <MatchDrawer
          match={drawerMatch}
          busy={busyId === drawerMatch.id}
          onClose={() => setOpen(null)}
          onPublish={mayPublish ? askPublish : undefined}
          onUnpublish={mayPublish ? (mt) => setPending({ kind: 'unpublish', match: mt }) : undefined}
          onDelete={mayDelete ? (mt) => setPending({ kind: 'delete', match: mt }) : undefined}
          onRestore={mayDelete ? restore : undefined}
          nav={
            index >= 0
              ? {
                  position: index + 1,
                  total,
                  onPrev: prevMatch ? () => setOpen(prevMatch.id) : undefined,
                  onNext: nextMatch ? () => setOpen(nextMatch.id) : undefined,
                  onPublishNext: nextMatch && mayPublish ? askPublishAndNext : undefined,
                }
              : undefined
          }
        />
      )}

      {pending && (
        <ConfirmDialog
          title={PENDING_TEXT[pending.kind].title}
          confirmLabel={PENDING_TEXT[pending.kind].confirm}
          busyLabel={PENDING_TEXT[pending.kind].busy}
          danger={pending.kind === 'delete'}
          busy={busyId === pending.match.id}
          onConfirm={confirmPending}
          onCancel={() => setPending(null)}
        >
          <strong className="text-ink">{players(pending.match)}</strong>{' '}
          {PENDING_TEXT[pending.kind].body}
        </ConfirmDialog>
      )}
    </div>
  );
};
