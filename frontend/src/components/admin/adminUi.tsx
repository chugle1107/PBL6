import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, Loader2, Search, X } from 'lucide-react';
import { Notice } from '../ui/Notice';
import { Pagination } from '../ui/Pagination';
import { PAGE_SIZE } from './adminFormat';

/**
 * Building blocks shared by the admin sections, in the same "court" language as the user pages:
 * ink text on white sheets over the pale ground, court green for the main action, orange for work
 * in progress, red only for what failed or is destructive.
 */

/** Page title, one plain line on what the page is for, and the page-wide actions on the right. */
export const SectionHeader: React.FC<{ title: string; description?: string; actions?: React.ReactNode }> = ({
  title,
  description,
  actions,
}) => (
  <header className="flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      <h1 className="text-2xl sm:text-3xl font-bold text-ink">{title}</h1>
      {description && <p className="text-sm text-ink/70 mt-1">{description}</p>}
    </div>
    {actions && <div className="flex items-center gap-2">{actions}</div>}
  </header>
);

export interface FilterTab {
  key: string;
  label: string;
  count?: number;
}

/** The same underline tabs as "Trận của tôi"; a count after the label when it is known. */
export const FilterTabs: React.FC<{
  tabs: FilterTab[];
  value: string;
  onChange: (key: string) => void;
  label: string;
  /** False when the parent row already draws the bottom line (tabs with a search box beside them). */
  bordered?: boolean;
}> = ({ tabs, value, onChange, label, bordered = true }) => (
  <div className={`flex gap-1 overflow-x-auto scrollbar-none ${bordered ? 'border-b border-ink/10' : ''}`} role="tablist" aria-label={label}>
    {tabs.map((tab) => (
      <button
        key={tab.key}
        type="button"
        role="tab"
        aria-selected={value === tab.key}
        onClick={() => onChange(tab.key)}
        className={`relative px-3 h-10 text-sm whitespace-nowrap transition-colors ${
          value === tab.key
            ? 'text-ink font-medium after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:bg-pitch'
            : 'text-ink/70 hover:text-ink'
        }`}
      >
        {tab.label}
        {tab.count !== undefined && tab.count > 0 && (
          <>
            {' '}
            <span className="ml-1 text-xs tabular-nums text-ink/60">{tab.count}</span>
          </>
        )}
      </button>
    ))}
  </div>
);

/** Shown instead of an empty table when a list failed to load, so "no data" is never faked. */
export const LoadError: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <Notice tone="error" action={{ label: 'Thử lại', onClick: onRetry }}>
    {message}
  </Notice>
);

/** "51–100 / 230" and the page buttons under an admin table; nothing when one page holds it all. */
export const AdminPager: React.FC<{ page: number; total: number; onChange: (page: number) => void }> = ({ page, total, onChange }) => {
  const totalPages = Math.ceil(total / PAGE_SIZE);
  if (totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 px-4 py-3 text-sm text-ink/70">
      <span className="tabular-nums">
        {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} / {total}
      </span>
      <Pagination page={page} totalPages={totalPages} onChange={onChange} />
    </div>
  );
};

/** The white sheet a list sits on. */
export const Sheet: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <section className={`rounded-lg border border-ink/10 bg-sheet ${className}`}>{children}</section>
);

/** Table classes shared by every admin list. */
export const tableClass = 'w-full text-left text-sm';
export const theadClass = 'border-b border-ink/10 text-xs font-medium text-ink/60';
export const thClass = 'px-4 py-2.5 font-medium whitespace-nowrap';
export const rowClass = 'border-b border-ink/5 last:border-0 hover:bg-ground/60 transition-colors';
export const tdClass = 'px-4 py-3 align-middle';

/** Placeholder rows while a list loads: the table keeps its shape instead of jumping. */
export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div className="divide-y divide-ink/5" aria-busy="true" aria-label="Đang tải">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-4 px-4 py-4">
        <div className="h-4 w-1/3 rounded bg-ink/[0.06] animate-pulse" />
        <div className="h-4 w-1/5 rounded bg-ink/[0.06] animate-pulse" />
        <div className="ml-auto h-7 w-24 rounded bg-ink/[0.06] animate-pulse" />
      </div>
    ))}
  </div>
);

type PillTone = 'pitch' | 'progress' | 'loss' | 'neutral' | 'info';

const PILL: Record<PillTone, string> = {
  pitch: 'bg-pitch-soft text-pitch-deep',
  progress: 'bg-pb/10 text-pb',
  loss: 'bg-loss/10 text-loss',
  neutral: 'bg-ink/[0.06] text-ink/70',
  info: 'bg-pa/10 text-pa',
};

export const Pill: React.FC<{ tone: PillTone; live?: boolean; children: React.ReactNode }> = ({ tone, live, children }) => (
  <span className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${PILL[tone]}`}>
    {live && <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" aria-hidden />}
    {children}
  </span>
);

/** Match states, in the words "Trận của tôi" uses, plus the two only the admin sees. */
const MATCH_STATUS: Record<string, { label: string; tone: PillTone }> = {
  PUBLISHED: { label: 'Công khai', tone: 'pitch' },
  ANALYZED: { label: 'Đã phân tích', tone: 'info' },
  ANALYZING: { label: 'AI đang phân tích', tone: 'progress' },
  READY: { label: 'Chưa phân tích', tone: 'neutral' },
  DRAFT: { label: 'Chưa có video', tone: 'neutral' },
};

/** A failed run sets the match back to READY, so the status alone would call it "Chưa phân tích". */
export const analysisFailed = (m: { status: string; analysisStatus?: string | null }) =>
  m.status === 'READY' && (m.analysisStatus === 'FAILED' || m.analysisStatus === 'UNSUPPORTED');

export const MatchStatusBadge: React.FC<{ status: string; deletedAt?: string | null; analysisStatus?: string | null }> = ({
  status,
  deletedAt,
  analysisStatus,
}) => {
  if (deletedAt) return <Pill tone="loss">Trong thùng rác</Pill>;
  if (analysisFailed({ status, analysisStatus })) return <Pill tone="loss">Phân tích lỗi</Pill>;
  const s = MATCH_STATUS[status] ?? { label: status, tone: 'neutral' as PillTone };
  return (
    <Pill tone={s.tone} live={status === 'ANALYZING'}>
      {s.label}
    </Pill>
  );
};

const AI_STATUS: Record<string, { label: string; tone: PillTone }> = {
  COMPLETED: { label: 'Hoàn tất', tone: 'pitch' },
  PROCESSING: { label: 'Đang chạy', tone: 'progress' },
  QUEUED: { label: 'Chờ đến lượt', tone: 'progress' },
  FAILED: { label: 'Lỗi', tone: 'loss' },
  UNSUPPORTED: { label: 'Video không hỗ trợ', tone: 'loss' },
  CANCELLED: { label: 'Đã hủy', tone: 'neutral' },
};

export const AiStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = AI_STATUS[status] ?? { label: status, tone: 'neutral' as PillTone };
  return (
    <Pill tone={s.tone} live={status === 'PROCESSING'}>
      {s.label}
    </Pill>
  );
};

/** Small square icon button for row actions; the label is the tooltip and the accessible name. */
export const IconAction: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }
> = ({ label, danger, className = '', children, ...rest }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    className={`inline-flex items-center justify-center w-8 h-8 rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
      danger ? 'text-ink/55 hover:text-loss hover:bg-loss/10' : 'text-ink/60 hover:text-ink hover:bg-ink/[0.06]'
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);

/** A labelled row action: outline by default, filled court green for the main one. */
export const TextAction: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; busy?: boolean }
> = ({ primary, busy, className = '', children, disabled, ...rest }) => (
  <button
    type="button"
    disabled={disabled || busy}
    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
      primary
        ? 'bg-pitch hover:bg-pitch-deep text-white'
        : 'border border-ink/15 bg-sheet text-ink hover:border-pitch hover:text-pitch-deep'
    } ${className}`}
    {...rest}
  >
    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />}
    {children}
  </button>
);

interface ConfirmDialogProps {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  busyLabel: string;
  danger?: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asks before anything a user would notice: hiding their match, locking them out, turning a link off. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  children,
  confirmLabel,
  busyLabel,
  danger,
  busy,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !busy && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  return (
    <div className="!m-0 fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 p-4 font-vn" onClick={() => !busy && onCancel()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-confirm-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-lg bg-sheet p-6 shadow-xl space-y-4 animate-fade-in"
      >
        <h2 id="admin-confirm-title" className="text-lg font-semibold text-ink">
          {title}
        </h2>
        <div className="text-sm text-ink/70 leading-relaxed">{children}</div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 h-9 rounded-md text-sm font-medium text-ink border border-ink/15 hover:border-ink/30"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            autoFocus
            className={`px-4 h-9 rounded-md text-sm font-medium text-white disabled:opacity-60 ${
              danger ? 'bg-loss hover:bg-loss/90' : 'bg-pitch hover:bg-pitch-deep'
            }`}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

/** The search field of a list: tabs on the left, this on the right; clears with one click. */
export const SearchBox: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string; label: string }> = ({
  value,
  onChange,
  placeholder,
  label,
}) => (
  <label className="relative mb-2 w-full sm:w-72">
    <span className="sr-only">{label}</span>
    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink/45" aria-hidden />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full h-9 pl-9 pr-8 rounded-md border border-ink/15 bg-sheet text-sm text-ink placeholder:text-ink/45 focus:outline-none focus:border-pitch focus:ring-2 focus:ring-pitch/20"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-ink/45 hover:text-ink"
        aria-label="Xóa từ khóa"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    )}
  </label>
);

/**
 * The detail panel that slides in from the right over a list, so the admin keeps their place in it.
 * Escape or a click on the shade closes it; focus moves in on open and back to the row on close.
 */
export const Drawer: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
  labelledBy: string;
  /** Controls beside the close button, such as previous and next. */
  headerActions?: React.ReactNode;
}> = ({ title, subtitle, onClose, footer, children, labelledBy, headerActions }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Once per opening: the parent passes a new onClose on every render.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      // A confirm dialog over the drawer takes Escape for itself.
      if (event.key === 'Escape' && !document.getElementById('admin-confirm-title')) onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  return (
    <div className="!m-0 fixed inset-0 z-[55] font-vn" role="presentation">
      <div className="absolute inset-0 bg-ink/40 animate-fade-in" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="absolute right-0 inset-y-0 w-full max-w-[34rem] bg-ground shadow-2xl flex flex-col animate-drawer-in"
      >
        <header className="flex items-start gap-3 bg-sheet border-b border-ink/10 px-6 py-4">
          <div className="flex-1 min-w-0">
            <h2 id={labelledBy} className="text-lg font-semibold text-ink leading-snug">
              {title}
            </h2>
            {subtitle && <div className="mt-0.5 text-sm text-ink/65">{subtitle}</div>}
          </div>
          {headerActions}
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="shrink-0 -mr-2 inline-flex items-center justify-center w-9 h-9 rounded-md text-ink/60 hover:text-ink hover:bg-ink/[0.06]"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 bg-sheet border-t border-ink/10 px-6 py-3">{footer}</footer>}
      </aside>
    </div>
  );
};

/** A titled block inside a drawer. */
export const DrawerSection: React.FC<{ title: string; aside?: React.ReactNode; children: React.ReactNode }> = ({ title, aside, children }) => (
  <section>
    <div className="flex items-baseline justify-between gap-3 mb-2">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {aside && <span className="text-xs text-ink/60">{aside}</span>}
    </div>
    {children}
  </section>
);

/** Figures in a drawer: a row of label over number, on one sheet. */
export const FigureRow: React.FC<{ items: { label: string; value: React.ReactNode; tone?: 'loss' }[] }> = ({ items }) => (
  <dl className="grid grid-cols-3 rounded-lg border border-ink/10 bg-sheet divide-x divide-ink/10">
    {items.map((item) => (
      <div key={item.label} className="px-4 py-3 min-w-0">
        <dt className="text-xs text-ink/60 truncate">{item.label}</dt>
        <dd className={`mt-1 font-score text-3xl font-semibold leading-none ${item.tone === 'loss' ? 'text-loss' : 'text-ink'}`}>
          {item.value}
        </dd>
      </div>
    ))}
  </dl>
);

/** The column a list is sorted by; null keeps the server's order (newest first). */
export type SortState = { key: string; dir: 'asc' | 'desc' } | null;

/** One click sorts high to low, the next low to high, the third goes back to the default order. */
export const nextSort = (current: SortState, key: string): SortState =>
  current?.key !== key ? { key, dir: 'desc' } : current.dir === 'desc' ? { key, dir: 'asc' } : null;

/** A column header that sorts the list; the arrow shows the order in force. */
export const SortHeader: React.FC<{
  label: string;
  sortKey: string;
  sort: SortState;
  onSort: (next: SortState) => void;
  className?: string;
}> = ({ label, sortKey, sort, onSort, className = '' }) => {
  const active = sort?.key === sortKey;
  const Icon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className={`${thClass} ${className}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(nextSort(sort, sortKey))}
        className={`-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pitch/40 ${
          active ? 'text-ink' : ''
        }`}
      >
        {label}
        <Icon className={`w-3.5 h-3.5 ${active ? '' : 'opacity-50'}`} aria-hidden />
      </button>
    </th>
  );
};

const HIDE_TEST_KEY = 'admin.hideTestAccounts';

/** Whether lists leave out the e2e and test accounts; remembered across visits and shared by the lists. */
export const useHideTest = () => {
  const [hideTest, setHideTest] = useState(() => localStorage.getItem(HIDE_TEST_KEY) === '1');
  const change = (next: boolean) => {
    localStorage.setItem(HIDE_TEST_KEY, next ? '1' : '0');
    setHideTest(next);
  };
  return [hideTest, change] as const;
};

/** A switch above a list to leave out the test accounts (emails starting "e2e" or with "test" before the @). */
export const HideTestToggle: React.FC<{ value: boolean; onChange: (v: boolean) => void }> = ({ value, onChange }) => (
  <label
    className="inline-flex items-center gap-2 h-8 px-1 text-sm text-ink/75 cursor-pointer select-none"
    title="Tài khoản có email bắt đầu bằng e2e hoặc có chữ test trước @"
  >
    <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
    <span
      aria-hidden
      className="relative w-8 h-[18px] rounded-full bg-ink/20 transition-colors peer-checked:bg-pitch peer-focus-visible:ring-2 peer-focus-visible:ring-pitch/40 after:absolute after:left-0.5 after:top-0.5 after:w-3.5 after:h-3.5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-3.5"
    />
    Ẩn tài khoản test
  </label>
);

/** Downloads the list as it is filtered now, as a CSV file. */
export const ExportButton: React.FC<{ onExport: () => Promise<void> }> = ({ onExport }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await onExport();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={run}
      disabled={busy}
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-ink/15 bg-sheet text-sm font-medium text-ink hover:border-pitch hover:text-pitch-deep disabled:opacity-60"
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <Download className="w-3.5 h-3.5" aria-hidden />}
      {busy ? 'Đang xuất…' : 'Xuất CSV'}
    </button>
  );
};
