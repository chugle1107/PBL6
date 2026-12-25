import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronRight, Globe, History, Link2, Loader2, Lock, PowerOff, RefreshCw, Sparkles, Table2 } from 'lucide-react';
import { getTrends, listAuditLog } from '../../api/admin';
import { can } from '../../auth/session';
import type { AdminTrends, AuditEntry } from '../../types/admin';
import type { AdminOutletContext } from '../layout/AdminLayout';
import { ActivityChart } from './ActivityChart';
import { AuditFeed } from './AuditFeed';
import { SystemStatus, workerState } from './SystemStatus';
import { LoadError, SectionHeader, Sheet, useHideTest } from './adminUi';
import { formatBytes, loadErrorText, numberFormat } from './adminFormat';

const RANGES = [7, 30, 90];

/** Work is listed only for a role that may open the section it leads to. */
const OPENS_WITH: Record<string, string> = {
  '/admin/ai-monitor': 'ADMIN_AI_VIEW',
  '/admin/matches': 'ADMIN_MATCH_VIEW',
  '/admin/content': 'ADMIN_CONTENT_VIEW',
  '/admin/users': 'ADMIN_USER_VIEW',
};

/**
 * /admin: the state of the system at a glance. The ink scoreboard on top (the broadcast language of the
 * user pages) ends in the worker's on-air lamp; then the work waiting for the admin beside what admins did
 * last, the day-by-day activity, and how matches, analyses and storage are spread.
 */
export const OverviewSection: React.FC<AdminOutletContext> = ({ metrics, metricsLoading, metricsError, refreshMetrics, health, healthError }) => {
  const m = metrics;
  const [hideTest] = useHideTest();
  const breakdown = m?.matchStatusBreakdown ?? {};
  const fmt = (n?: number) => (n === undefined ? '–' : numberFormat.format(n));

  const [days, setDays] = useState(30);
  const [trends, setTrends] = useState<AdminTrends | null>(null);
  const [trendsLoading, setTrendsLoading] = useState(true);
  const [trendsError, setTrendsError] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [recent, setRecent] = useState<AuditEntry[] | null>(null);

  const loadTrends = async (d: number) => {
    setTrendsLoading(true);
    try {
      setTrends(await getTrends(d));
      setTrendsError(null);
    } catch (err) {
      setTrendsError(loadErrorText(err, 'số liệu hoạt động'));
    } finally {
      setTrendsLoading(false);
    }
  };

  const loadRecent = async () => {
    try {
      setRecent((await listAuditLog('ALL', 4)).data || []);
    } catch {
      setRecent([]); // The log is a side panel; the overview stays useful without it.
    }
  };

  useEffect(() => {
    loadTrends(days);
  }, [days]);

  useEffect(() => {
    loadRecent();
  }, []);

  const refreshAll = () => {
    refreshMetrics();
    loadTrends(days);
    loadRecent();
  };

  const worker = workerState(health);
  const todo: { to: string; icon: React.FC<{ className?: string }>; tone: string; count: number | null; text: string; action: string }[] = m
    ? [
        ...(worker === 'off' && (health?.queuedAnalyses ?? 0) > 0
          ? [
              {
                to: '/admin/ai-monitor?status=QUEUED',
                icon: PowerOff,
                tone: 'text-loss bg-loss/10',
                count: health?.queuedAnalyses ?? 0,
                text: 'trận đang chờ máy phân tích, nhưng worker GPU đang tắt',
                action: 'Xem hàng chờ',
              },
            ]
          : []),
        {
          to: '/admin/ai-monitor?status=FAILED&current=1',
          icon: AlertTriangle,
          tone: 'text-loss bg-loss/10',
          count: m.failedCurrentAnalyses,
          text: 'trận có lần phân tích mới nhất bị lỗi, chưa có kết quả',
          action: 'Xem và chạy lại',
        },
        {
          to: '/admin/matches?status=ANALYZED',
          icon: Globe,
          tone: 'text-pa bg-pa/10',
          count: hideTest ? m.analyzedMatchesOfRealUsers : m.analyzedMatches,
          text: 'trận đã phân tích xong, chưa đưa lên thư viện công khai',
          action: 'Duyệt công khai',
        },
        {
          to: '/admin/ai-monitor?status=PROCESSING',
          icon: Loader2,
          tone: 'text-pb bg-pb/10',
          count: m.processingAiAnalyses,
          text: 'phiên đang chạy hoặc chờ đến lượt',
          action: 'Theo dõi',
        },
        {
          to: '/admin/content',
          icon: Link2,
          tone: 'text-ink/70 bg-ink/[0.06]',
          count: m.sharedReports ?? 0,
          text: 'báo cáo trinh sát đang mở cho bất kỳ ai có link',
          action: 'Kiểm tra',
        },
        {
          to: '/admin/users?status=LOCKED',
          icon: Lock,
          tone: 'text-ink/70 bg-ink/[0.06]',
          count: m.lockedUsers,
          text: 'tài khoản đang bị khóa',
          action: 'Xem danh sách',
        },
      ].filter((t) => (t.count ?? 0) > 0 && can(OPENS_WITH[t.to.split('?')[0]]))
    : [];

  const matchParts = [
    { key: 'PUBLISHED', label: 'Công khai', value: m?.publishedMatches ?? 0, color: 'bg-pitch' },
    { key: 'ANALYZED', label: 'Đã phân tích', value: m?.analyzedMatches ?? 0, color: 'bg-pa' },
    { key: 'ANALYZING', label: 'AI đang phân tích', value: breakdown.ANALYZING ?? 0, color: 'bg-pb' },
    { key: 'READY', label: 'Chưa phân tích', value: breakdown.READY ?? 0, color: 'bg-ink/35' },
    { key: 'DRAFT', label: 'Chưa có video', value: m?.draftMatches ?? 0, color: 'bg-ink/15' },
  ];

  const aiParts = [
    { key: 'COMPLETED', label: 'Hoàn tất', value: m?.completedAiAnalyses ?? 0, color: 'bg-pitch' },
    { key: 'PROCESSING', label: 'Đang chạy hoặc chờ', value: m?.processingAiAnalyses ?? 0, color: 'bg-pb' },
    { key: 'FAILED', label: 'Lỗi', value: m?.failedAiAnalyses ?? 0, color: 'bg-loss' },
    { key: 'CANCELLED', label: 'Đã hủy', value: m?.aiStatusBreakdown?.CANCELLED ?? 0, color: 'bg-ink/15' },
  ];

  const storage = health?.storage;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Tổng quan"
        description="Máy phân tích có đang chạy không, việc gì đang chờ bạn, và hệ thống được dùng thế nào."
        actions={
          <button
            type="button"
            onClick={refreshAll}
            disabled={metricsLoading}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-ink/15 bg-sheet text-sm font-medium text-ink hover:border-pitch hover:text-pitch-deep disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${metricsLoading ? 'animate-spin' : ''}`} aria-hidden />
            Làm mới
          </button>
        }
      />

      {metricsError && <LoadError message={metricsError} onRetry={refreshMetrics} />}

      {/* The scoreboard: four numbers in broadcast type, each opening the page behind it, over the worker lamp. */}
      <div className="rounded-lg bg-ink text-white overflow-hidden shadow-[inset_0_-3px_0_#6FCF97]">
        <dl className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-white/10">
          <Score to="/admin/users" label="Người dùng" value={fmt(m?.totalUsers)} sub={m ? `${fmt(m.activeUsers)} đang hoạt động` : ''} />
          <Score to="/admin/matches" label="Trận đấu" value={fmt(m?.totalMatches)} sub={m ? `${fmt(m.deletedMatches)} trong thùng rác` : ''} />
          <Score to="/admin/matches?status=PUBLISHED" label="Trên thư viện công khai" value={fmt(m?.publishedMatches)} sub="Khách xem được" />
          <Score
            to="/admin/ai-monitor"
            label="Phân tích AI thành công"
            value={m ? `${numberFormat.format(m.aiSuccessRate)}%` : '–'}
            sub={m ? `${fmt(m.completedAiAnalyses)} trên ${fmt(m.completedAiAnalyses + m.failedAiAnalyses)} phiên đã xong` : ''}
            meter={m ? m.aiSuccessRate : undefined}
          />
        </dl>
        <SystemStatus health={health} error={healthError} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Sheet className={can('ADMIN_AUDIT_VIEW') ? 'lg:col-span-3' : 'lg:col-span-5'}>
          <h2 className="px-5 pt-4 pb-3 text-base font-semibold text-ink border-b border-ink/10">Cần xử lý</h2>
          {!m ? (
            <div className="p-5 space-y-3" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-10 rounded bg-ink/[0.06] animate-pulse" />
              ))}
            </div>
          ) : todo.length === 0 ? (
            <div className="flex items-center gap-3 px-5 py-8 text-sm text-ink/70">
              <span className="flex items-center justify-center w-9 h-9 rounded-full bg-pitch-soft text-pitch-deep">
                <Sparkles className="w-4 h-4" />
              </span>
              Không có việc gì đang chờ. Các phân tích đều đã xong và mọi trận phân tích xong đã được duyệt.
            </div>
          ) : (
            <ul className="divide-y divide-ink/5">
              {todo.map((t) => {
                const Icon = t.icon;
                return (
                  <li key={t.to + t.text}>
                    <Link to={t.to} className="group flex items-center gap-3 px-5 py-3 hover:bg-ground/60 transition-colors">
                      <span className={`flex items-center justify-center w-8 h-8 rounded-md shrink-0 ${t.tone}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="flex-1 min-w-0 text-sm text-ink/80">
                        <strong className="font-semibold text-ink tabular-nums">{fmt(t.count ?? 0)}</strong> {t.text}
                      </span>
                      <span className="hidden sm:inline text-sm font-medium text-pitch-deep group-hover:underline whitespace-nowrap">
                        {t.action}
                      </span>
                      <ChevronRight className="w-4 h-4 text-ink/40 group-hover:text-pitch-deep shrink-0" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Sheet>

        {can('ADMIN_AUDIT_VIEW') && (
          <Sheet className="lg:col-span-2">
            <div className="flex items-baseline justify-between px-5 pt-4 pb-3 border-b border-ink/10">
              <h2 className="text-base font-semibold text-ink">Thao tác gần đây</h2>
              <Link to="/admin/audit" className="text-sm font-medium text-pitch-deep hover:underline">
                Xem nhật ký
              </Link>
            </div>
            <div className="px-5 py-4">
              {recent === null ? (
                <div className="space-y-3" aria-busy="true">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-8 rounded bg-ink/[0.06] animate-pulse" />
                  ))}
                </div>
              ) : recent.length === 0 ? (
                <p className="flex items-center gap-2 text-sm text-ink/65 py-3">
                  <History className="w-4 h-4 text-ink/45" aria-hidden />
                  Chưa có thao tác nào. Khi bạn công khai, khóa hay xóa, việc đó sẽ được ghi ở đây.
                </p>
              ) : (
                <AuditFeed entries={recent} />
              )}
            </div>
          </Sheet>
        )}
      </div>

      <Sheet>
        <div className="flex flex-wrap items-center gap-3 px-5 pt-4 pb-2">
          <h2 className="text-base font-semibold text-ink mr-auto">Hoạt động theo ngày</h2>
          <div className="inline-flex rounded-md border border-ink/15 p-0.5" role="radiogroup" aria-label="Khoảng thời gian">
            {RANGES.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={days === d}
                onClick={() => setDays(d)}
                className={`h-7 px-2.5 rounded text-sm transition-colors ${days === d ? 'bg-ink text-white font-medium' : 'text-ink/70 hover:text-ink'}`}
              >
                {d} ngày
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-sm transition-colors ${showTable ? 'bg-ink/[0.08] text-ink font-medium' : 'text-ink/70 hover:text-ink hover:bg-ink/[0.05]'}`}
          >
            <Table2 className="w-4 h-4" aria-hidden />
            Xem bảng
          </button>
        </div>
        {trendsError && !trends ? (
          <div className="px-5 pb-5">
            <LoadError message={trendsError} onRetry={() => loadTrends(days)} />
          </div>
        ) : !trends ? (
          <div className="px-5 pb-5 space-y-2" aria-busy="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-10 rounded bg-ink/[0.05] animate-pulse" />
            ))}
          </div>
        ) : (
          // A refetch keeps the last chart, dimmed, instead of flashing a skeleton.
          <div className={`transition-opacity ${trendsLoading ? 'opacity-50' : ''}`} aria-busy={trendsLoading}>
            <ActivityChart series={trends.series} showTable={showTable} />
          </div>
        )}
      </Sheet>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3 items-start">
        <Sheet className="p-5">
          <Distribution title="Trận theo trạng thái" total={m?.totalMatches} parts={matchParts} linkTo={(k) => `/admin/matches?status=${k}`} />
        </Sheet>
        <Sheet className="p-5">
          <Distribution title="Phiên phân tích AI" total={m?.totalAiAnalyses} parts={aiParts} linkTo={(k) => `/admin/ai-monitor?status=${k}`} />
        </Sheet>
        <Sheet className="p-5 md:col-span-2 xl:col-span-1">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-semibold text-ink">Lưu trữ</h2>
            <span className="text-sm text-ink/60">{storage ? formatBytes(storage.uploadedVideoBytes + storage.highlightBytes) : ''}</span>
          </div>
          {storage ? (
            <dl className="mt-3 divide-y divide-ink/5 text-sm">
              <StorageRow label="Video người dùng tải lên" count={`${numberFormat.format(storage.uploadedVideos)} video`} size={formatBytes(storage.uploadedVideoBytes)} />
              <StorageRow label="Video highlight đã dựng" count={`${numberFormat.format(storage.highlightReels)} video`} size={formatBytes(storage.highlightBytes)} />
              <StorageRow label="Trận từ YouTube" count={`${numberFormat.format(storage.youtubeVideos)} trận`} size="Không tốn dung lượng" />
            </dl>
          ) : (
            <div className="mt-3 space-y-2" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-6 rounded bg-ink/[0.05] animate-pulse" />
              ))}
            </div>
          )}
          {m && (
            <p className="mt-4 pt-4 border-t border-ink/10 text-sm text-ink/70">
              Người dùng đã chia sẻ <strong className="text-ink">{fmt(m.sharedReports ?? 0)}</strong> báo cáo trinh sát.{' '}
              <Link to="/admin/content" className="font-medium text-pitch-deep hover:underline">
                Xem nội dung chia sẻ
              </Link>
            </p>
          )}
        </Sheet>
      </div>
    </div>
  );
};

const Score: React.FC<{ to: string; label: string; value: string; sub: string; meter?: number }> = ({ to, label, value, sub, meter }) => (
  <Link to={to} className="group block px-5 py-4 hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40">
    <dt className="text-sm text-white/70">{label}</dt>
    <dd className="font-score text-5xl font-semibold leading-none mt-2">{value}</dd>
    {/* A meter against 100%, on a track of the same light, for the one ratio on the board. */}
    {meter !== undefined && (
      <dd className="mt-2.5 h-1.5 rounded-full bg-white/15 overflow-hidden" aria-hidden>
        <span className="block h-full rounded-full bg-[#6FCF97]" style={{ width: `${Math.min(100, Math.max(0, meter))}%` }} />
      </dd>
    )}
    <dd className="text-xs text-white/60 mt-2 truncate">{sub}</dd>
  </Link>
);

const StorageRow: React.FC<{ label: string; count: string; size: string }> = ({ label, count, size }) => (
  <div className="flex items-baseline gap-3 py-2">
    <dt className="flex-1 min-w-0 text-ink/75">{label}</dt>
    <dd className="text-ink/60 tabular-nums whitespace-nowrap">{count}</dd>
    <dd className="min-w-[4.5rem] text-right font-medium text-ink tabular-nums whitespace-nowrap">{size}</dd>
  </div>
);

/** One stacked bar plus its legend; every legend row opens the filtered list. */
const Distribution: React.FC<{
  title: string;
  total?: number;
  parts: { key: string; label: string; value: number; color: string }[];
  linkTo: (key: string) => string;
}> = ({ title, total, parts, linkTo }) => {
  const sum = parts.reduce((acc, p) => acc + p.value, 0);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <span className="text-sm text-ink/60 tabular-nums">{total !== undefined ? numberFormat.format(total) : ''}</span>
      </div>
      <div className="mt-3 flex h-2.5 rounded-full overflow-hidden bg-ink/[0.06]" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(', ')}>
        {sum > 0 &&
          parts.filter((p) => p.value > 0).map((p) => (
            <span key={p.key} className={`${p.color} h-full border-r-2 border-sheet last:border-r-0`} style={{ width: `${(p.value / sum) * 100}%` }} />
          ))}
      </div>
      <ul className="mt-3 space-y-0.5">
        {parts.map((p) => (
          <li key={p.key}>
            <Link to={linkTo(p.key)} className="flex items-center gap-2 rounded px-1 -mx-1 py-1 text-sm hover:bg-ground">
              <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${p.color}`} aria-hidden />
              <span className="flex-1 text-ink/80">{p.label}</span>
              <span className="tabular-nums font-medium text-ink">{numberFormat.format(p.value)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};
