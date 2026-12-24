import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { History } from 'lucide-react';
import { listAuditLog } from '../../api/admin';
import type { AuditEntry } from '../../types/admin';
import { EmptyState } from '../ui/EmptyState';
import { AuditFeed } from './AuditFeed';
import { FilterTabs, LoadError, AdminPager, SectionHeader, Sheet, SkeletonRows } from './adminUi';
import { usePage } from '../ui/Pagination';
import { PAGE_SIZE, loadErrorText } from './adminFormat';
import { useLatestRequest } from '../../hooks/useLatestRequest';

const TYPES = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'MATCH', label: 'Trận đấu' },
  { key: 'USER', label: 'Tài khoản' },
  { key: 'ANALYSIS', label: 'Phân tích AI' },
  { key: 'REPORT', label: 'Link chia sẻ' },
  { key: 'HIGHLIGHT', label: 'Highlight' },
  { key: 'ROLE', label: 'Vai trò' },
];

/** "Hôm nay", "Hôm qua", or the date, for the heading above each day's lines. */
const dayHeading = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Hôm nay';
  if (d.toDateString() === yesterday.toDateString()) return 'Hôm qua';
  return d.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
};

/** /admin/audit: what admins did, newest first, a day at a time. */
export const AuditSection: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const type = TYPES.some((t) => t.key === params.get('type')) ? (params.get('type') as string) : 'ALL';

  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pageIndex, setPageIndex] = usePage(type);
  const startRequest = useLatestRequest();
  const fetchLog = async (t: string, pg = pageIndex, spinner = true) => {
    const isLatest = startRequest();
    try {
      if (spinner) setLoading(true);
      const page = await listAuditLog(t, PAGE_SIZE, pg);
      if (!isLatest()) return;
      setEntries(page.data || []);
      setTotal(page.pagination?.totalElements ?? (page.data || []).length);
      setError(null);
    } catch (err) {
      if (isLatest()) setError(loadErrorText(err, 'nhật ký quản trị'));
    } finally {
      if (isLatest()) setLoading(false);
    }
  };

  useEffect(() => {
    fetchLog(type);
  }, [type, pageIndex]);

  const days: { heading: string; entries: AuditEntry[] }[] = [];
  for (const e of entries) {
    const heading = dayHeading(e.createdAt);
    const last = days[days.length - 1];
    if (last && last.heading === heading) last.entries.push(e);
    else days.push({ heading, entries: [e] });
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Nhật ký quản trị"
        description="Ai đã công khai, khóa, xóa hay chạy lại cái gì, kèm lý do nếu có. Chỉ quản trị viên xem được."
      />
      <FilterTabs
        tabs={TYPES}
        value={type}
        onChange={(key) => setParams(key === 'ALL' ? {} : { type: key }, { replace: true })}
        label="Lọc nhật ký theo loại"
      />

      {error && <LoadError message={error} onRetry={() => fetchLog(type)} />}

      <Sheet className="overflow-hidden">
        {loading ? (
          <SkeletonRows />
        ) : !error && entries.length === 0 ? (
          <EmptyState
            compact
            icon={History}
            title={type === 'ALL' ? 'Chưa có thao tác nào được ghi' : 'Chưa có thao tác nào ở mục này'}
            description="Mỗi lần công khai, gỡ, xóa, khôi phục trận, khóa tài khoản hay chạy lại phân tích sẽ được ghi ở đây."
          />
        ) : (
          <div className="divide-y divide-ink/10">
            {days.map((d) => (
              <section key={d.heading} className="px-5 py-4">
                <h2 className="mb-3 text-sm font-semibold text-ink first-letter:uppercase">{d.heading}</h2>
                <AuditFeed entries={d.entries} underDay />
              </section>
            ))}
          </div>
        )}
        {!loading && <AdminPager page={pageIndex} total={total} onChange={setPageIndex} />}
      </Sheet>
    </div>
  );
};
