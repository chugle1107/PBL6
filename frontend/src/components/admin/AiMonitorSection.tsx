import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Cpu, ExternalLink, RotateCcw, Square } from 'lucide-react';
import { cancelAnalysisAsAdmin, listAnalyses, retryAnalysisAsAdmin } from '../../api/admin';
import { errorMessage } from '../../api/errors';
import { can } from '../../auth/session';
import type { AdminAnalysis } from '../../types/admin';
import type { AdminOutletContext } from '../layout/AdminLayout';
import { EmptyState } from '../ui/EmptyState';
import { toast } from '../ui/toastBus';
import {
  AiStatusBadge,
  ConfirmDialog,
  FilterTabs,
  LoadError,
  AdminPager,
  SectionHeader,
  Sheet,
  SkeletonRows,
  TextAction,
  rowClass,
  tableClass,
  tdClass,
  thClass,
  theadClass,
} from './adminUi';
import { usePage } from '../ui/Pagination';
import { PAGE_SIZE, formatDateTime, formatSpan, loadErrorText, secondsBetween, timeAgo } from './adminFormat';
import { useLatestRequest } from '../../hooks/useLatestRequest';

/** The list refreshes itself this often while the page is open. */
const POLL_MS = 5000;

const STATUSES = ['ALL', 'PROCESSING', 'QUEUED', 'FAILED', 'UNSUPPORTED', 'COMPLETED', 'CANCELLED'];
const RETRYABLE = ['FAILED', 'UNSUPPORTED', 'CANCELLED'];

/** /admin/ai-monitor: every AI analysis, refreshed while open, with retry for the ones that stopped and cancel for the running ones. */
export const AiMonitorSection: React.FC<AdminOutletContext> = ({ metrics, refreshMetrics }) => {
  const mayManage = can('ADMIN_AI_MANAGE');
  const [params, setParams] = useSearchParams();
  const status = STATUSES.includes(params.get('status') ?? '') ? (params.get('status') as string) : 'ALL';
  const setStatus = (key: string) => setParams(key === 'ALL' ? {} : { status: key }, { replace: true });
  /** Failures only: leave out runs the match has replaced with a newer one. */
  const currentOnly = status === 'FAILED' && params.get('current') === '1';
  const setCurrentOnly = (on: boolean) => setParams(on ? { status, current: '1' } : { status }, { replace: true });

  const [analyses, setAnalyses] = useState<AdminAnalysis[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toCancel, setToCancel] = useState<AdminAnalysis | null>(null);
  /** Error messages opened in full; the rest stay at two lines. */
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const [pageIndex, setPageIndex] = usePage(`${status}|${currentOnly}`);
  const startRequest = useLatestRequest();
  const pendingRequests = useRef(0);
  const fetchAnalyses = async (s: string, showSpinner = true, pg = pageIndex) => {
    const isLatest = startRequest();
    pendingRequests.current += 1;
    try {
      if (showSpinner) setLoading(true);
      const page = await listAnalyses(s, PAGE_SIZE, pg, currentOnly);
      if (!isLatest()) return;
      setAnalyses(page.data || []);
      setTotal(page.pagination?.totalElements ?? (page.data || []).length);
      setLoadError(null);
    } catch (err) {
      if (isLatest()) setLoadError(loadErrorText(err, 'danh sách phiên phân tích'));
    } finally {
      pendingRequests.current -= 1;
      if (isLatest()) setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalyses(status, true);
  }, [status, currentOnly, pageIndex]);  

  // Refresh while open, skipping hidden tabs and, on a slow connection, a turn whose previous answer is still on its way.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && pendingRequests.current === 0) fetchAnalyses(status, false);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [status, currentOnly, pageIndex]);  

  const retry = async (a: AdminAnalysis) => {
    setBusyId(a.id);
    try {
      const res = await retryAnalysisAsAdmin(a.id);
      toast.success(`Đã chạy lại phân tích trận #${a.matchId} (phiên mới #${res.analysisId}).`);
      await fetchAnalyses(status, false);
      refreshMetrics();
    } catch (err) {
      toast.error(errorMessage(err, 'Không chạy lại được phiên phân tích.'));
    } finally {
      setBusyId(null);
    }
  };

  const cancel = async (a: AdminAnalysis) => {
    setBusyId(a.id);
    try {
      await cancelAnalysisAsAdmin(a.id);
      toast.success(`Đã hủy phân tích trận #${a.matchId}. Chủ trận sẽ thấy quản trị viên đã hủy.`);
      setToCancel(null);
      await fetchAnalyses(status, false);
      refreshMetrics();
    } catch (err) {
      toast.error(errorMessage(err, 'Không hủy được phiên phân tích.'));
    } finally {
      setBusyId(null);
    }
  };

  const b = metrics?.aiStatusBreakdown ?? {};
  const unsupported = b.UNSUPPORTED ?? 0;
  const tabs = [
    { key: 'ALL', label: 'Tất cả', count: metrics?.totalAiAnalyses },
    { key: 'PROCESSING', label: 'Đang chạy', count: b.PROCESSING },
    { key: 'QUEUED', label: 'Chờ đến lượt', count: b.QUEUED },
    // FAILED in the numbers counts unsupported videos too; the tab lists real failures only.
    { key: 'FAILED', label: 'Lỗi', count: b.FAILED !== undefined ? b.FAILED - unsupported : undefined },
    { key: 'UNSUPPORTED', label: 'Video không hỗ trợ', count: b.UNSUPPORTED },
    { key: 'COMPLETED', label: 'Hoàn tất', count: metrics?.completedAiAnalyses },
    { key: 'CANCELLED', label: 'Đã hủy', count: b.CANCELLED },
  ];

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Phân tích AI"
        description="Mọi lần AI phân tích video, cập nhật mỗi 5 giây. Phiên đang chạy hủy được; phiên lỗi hoặc đã hủy chạy lại được nếu là lần mới nhất của trận."
      />

      <FilterTabs tabs={tabs} value={status} onChange={setStatus} label="Lọc phiên phân tích theo trạng thái" />

      {status === 'FAILED' && (
        <label className="inline-flex items-center gap-2 text-sm text-ink/75 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={currentOnly}
            onChange={(e) => setCurrentOnly(e.target.checked)}
            className="w-4 h-4 accent-pitch"
          />
          Chỉ lần chạy mới nhất của mỗi trận
        </label>
      )}

      {loadError && <LoadError message={loadError} onRetry={() => fetchAnalyses(status, true)} />}

      <Sheet className="overflow-hidden">
        {loading ? (
          <SkeletonRows />
        ) : !loadError && analyses.length === 0 ? (
          <EmptyState
            compact
            icon={Cpu}
            title={status === 'FAILED' ? 'Không có phiên nào bị lỗi' : 'Không có phiên phân tích nào ở mục này'}
            action={status !== 'ALL' ? { label: 'Xem tất cả phiên', onClick: () => setStatus('ALL') } : undefined}
          />
        ) : (
          <div className="relative overflow-x-auto">
            <table className={tableClass}>
              <thead className={theadClass}>
                <tr>
                  <th className={thClass}>Phiên</th>
                  <th className={thClass}>Trận</th>
                  <th className={thClass}>Tình trạng</th>
                  <th className={`${thClass} hidden xl:table-cell`}>Thời gian</th>
                  <th className={thClass}>Chạy trong</th>
                  <th className={`${thClass} text-right`}>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {analyses.map((a) => {
                  const running = a.status === 'PROCESSING' || a.status === 'QUEUED';
                  const stopped = RETRYABLE.includes(a.status);
                  // Running an earlier run again would take down the newer result; the server refuses it too.
                  const canRetry = stopped && a.isCurrent;
                  const model = [a.modelName, a.modelVersion].filter(Boolean).join(' ');
                  // A running session counts up to now; a finished one from start to end.
                  const took = secondsBetween(a.startedAt, a.completedAt ?? (running ? new Date().toISOString() : null));
                  const open = expanded.has(a.id);
                  return (
                    <tr key={a.id} className={rowClass}>
                      <td className={`${tdClass} whitespace-nowrap`}>
                        <p className="font-medium text-ink tabular-nums" title={model || undefined}>#{a.id}</p>
                        <p className="text-xs text-ink/60">{!a.isCurrent ? 'Lần chạy cũ' : stopped ? 'Lần mới nhất' : 'Kết quả đang dùng'}</p>
                      </td>
                      <td className={`${tdClass} max-w-[18rem]`}>
                        <p className="font-medium text-ink truncate">
                          {a.playerAName || 'Người chơi A'} gặp {a.playerBName || 'Người chơi B'}
                        </p>
                        <p className="text-xs text-ink/60 truncate">{a.ownerEmail || 'Hệ thống'}</p>
                      </td>
                      <td className={`${tdClass} min-w-[14rem] max-w-[20rem]`}>
                        <AiStatusBadge status={a.status} />
                        {running && (
                          <div className="mt-2">
                            <div className="h-1.5 rounded-full bg-ink/[0.08] overflow-hidden">
                              <div className="h-full bg-pb transition-[width] duration-500" style={{ width: `${Math.max(a.progressPercent || 0, 3)}%` }} />
                            </div>
                            <p className="mt-1 text-xs text-ink/60 truncate tabular-nums">
                              {a.progressPercent || 0}%{a.currentStage && <> · {a.currentStage}</>}
                            </p>
                          </div>
                        )}
                        {/* Only a stopped session has a reason worth showing; a completed one may keep an old note. */}
                        {stopped && (a.errorCode || a.errorMessage) && (
                          <button
                            type="button"
                            onClick={() => toggle(a.id)}
                            aria-expanded={open}
                            className={`mt-1.5 text-left text-xs break-words hover:underline ${open ? 'block' : 'line-clamp-2'} ${a.status === 'CANCELLED' ? 'text-ink/60' : 'text-loss'}`}
                            title={open ? 'Thu gọn' : 'Xem đầy đủ'}
                          >
                            {a.errorMessage || a.errorCode}
                            {a.errorCode && a.errorMessage && <span className="opacity-70"> ({a.errorCode})</span>}
                          </button>
                        )}
                      </td>
                      <td className={`${tdClass} hidden xl:table-cell whitespace-nowrap text-ink/70`}>
                        <p title={formatDateTime(a.createdAt)}>Bắt đầu {timeAgo(a.startedAt || a.createdAt)}</p>
                        {a.completedAt && (
                          <p className="text-xs text-ink/60" title={formatDateTime(a.completedAt)}>
                            Xong {timeAgo(a.completedAt)}
                          </p>
                        )}
                      </td>
                      <td className={`${tdClass} whitespace-nowrap text-ink/70 tabular-nums`}>
                        {took && took > 0 ? formatSpan(took) : <span className="text-ink/35">–</span>}
                        {/* Below xl the time column is gone; when it started rides here. */}
                        <p className="xl:hidden text-xs text-ink/55" title={formatDateTime(a.createdAt)}>
                          {timeAgo(a.startedAt || a.createdAt)}
                        </p>
                      </td>
                      <td className={`${tdClass} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1.5">
                          {running && mayManage && (
                            <TextAction busy={busyId === a.id} onClick={() => setToCancel(a)} className="hover:!border-loss hover:!text-loss">
                              {busyId !== a.id && <Square className="w-3 h-3" aria-hidden />}
                              Hủy
                            </TextAction>
                          )}
                          {canRetry && mayManage && (
                            <TextAction primary={a.status !== 'CANCELLED'} busy={busyId === a.id} onClick={() => retry(a)}>
                              {busyId !== a.id && <RotateCcw className="w-3.5 h-3.5" aria-hidden />}
                              Chạy lại
                            </TextAction>
                          )}
                          {a.matchId && (
                            <Link
                              to={`/matches/${a.matchId}`}
                              target="_blank"
                              title="Mở trận trong tab mới"
                              aria-label={`Mở trận #${a.matchId} trong tab mới`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-md text-ink/60 hover:text-ink hover:bg-ink/[0.06]"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </Link>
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

      {toCancel && (
        <ConfirmDialog
          title="Hủy phiên phân tích này?"
          confirmLabel="Hủy phân tích"
          busyLabel="Đang hủy…"
          danger
          busy={busyId === toCancel.id}
          onConfirm={() => cancel(toCancel)}
          onCancel={() => setToCancel(null)}
        >
          Trận <strong className="text-ink">{toCancel.playerAName || 'Người chơi A'} gặp {toCancel.playerBName || 'Người chơi B'}</strong>{' '}
          sẽ dừng phân tích và trở về trạng thái chưa phân tích. Chủ trận thấy quản trị viên đã hủy; bạn chạy lại được sau.
        </ConfirmDialog>
      )}
    </div>
  );
};
