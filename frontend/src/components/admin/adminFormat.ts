import { errorMessage, errorStatus, isNetworkError } from '../../api/errors';
import { decimal1 } from '../../utils/numbers';

/** Plain helpers shared by the admin sections. */

/** Rows fetched per request; "Tải thêm" asks for the next batch. */
export const PAGE_SIZE = 50;

/** The server's message when there is one, otherwise what went wrong in plain words. */
export const loadErrorText = (err: unknown, what: string) =>
  errorMessage(
    err,
    isNetworkError(err)
      ? `Không kết nối được máy chủ nên chưa tải được ${what}.`
      : `Không tải được ${what} (lỗi ${errorStatus(err)}).`,
  );

export const numberFormat = new Intl.NumberFormat('vi-VN');

export const formatDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '');

export const formatDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

export const formatTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';

/** "5 phút trước", for things that just happened; older ones get the date. */
export const timeAgo = (iso?: string | null) => {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return formatDate(iso);
};

export const formatDuration = (seconds?: number | null) => {
  if (!seconds) return '';
  const total = Math.round(Number(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export const formatSize = (bytes?: number | null) => {
  if (!bytes) return '';
  return bytes >= 1024 * 1024 ? `${decimal1(bytes / 1024 / 1024)} MB` : `${Math.round(bytes / 1024)} KB`;
};

export const getLevelLabel = (level?: string | null) => {
  switch (level) {
    case 'BEGINNER':
      return 'Mới chơi';
    case 'INTERMEDIATE':
      return 'Phong trào';
    case 'ADVANCED':
      return 'Nâng cao';
    case 'PRO':
      return 'Chuyên nghiệp';
    default:
      return level || 'Chưa khai báo';
  }
};

/** Bytes up to gigabytes, for the storage figures. */
export const formatBytes = (bytes?: number | null) => {
  if (!bytes) return '0 MB';
  if (bytes >= 1024 ** 3) return `${decimal1(bytes / 1024 ** 3)} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
};

/** A span of work: "45 giây", "4 phút", "1 giờ 5 phút". */
export const formatSpan = (seconds?: number | null) => {
  if (seconds === null || seconds === undefined) return '';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} giây`;
  const minutes = Math.round(s / 60);
  if (minutes < 60) return `${minutes} phút`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} giờ ${m} phút` : `${h} giờ`;
};

/** Seconds between two instants, or null while one is missing. */
export const secondsBetween = (from?: string | null, to?: string | null) =>
  from && to ? (new Date(to).getTime() - new Date(from).getTime()) / 1000 : null;

/** What each line of the admin log says the admin did, as a verb phrase. */
export const AUDIT_ACTION: Record<string, { verb: string; tone: 'pitch' | 'loss' | 'neutral' | 'info' | 'progress' }> = {
  MATCH_PUBLISH: { verb: 'công khai trận', tone: 'pitch' },
  MATCH_UNPUBLISH: { verb: 'gỡ công khai trận', tone: 'neutral' },
  MATCH_DELETE: { verb: 'chuyển vào thùng rác trận', tone: 'loss' },
  MATCH_RESTORE: { verb: 'khôi phục trận', tone: 'info' },
  USER_LOCK: { verb: 'khóa tài khoản', tone: 'loss' },
  USER_UNLOCK: { verb: 'mở khóa tài khoản', tone: 'info' },
  ANALYSIS_RETRY: { verb: 'chạy lại phân tích', tone: 'progress' },
  ANALYSIS_CANCEL: { verb: 'hủy phân tích', tone: 'neutral' },
  SHARE_REVOKE: { verb: 'tắt link chia sẻ báo cáo', tone: 'neutral' },
  NOTE_SHARE_REVOKE: { verb: 'tắt link ghi chú của trận', tone: 'neutral' },
  HIGHLIGHT_DELETE: { verb: 'xóa video highlight', tone: 'loss' },
  USER_ROLE_CHANGE: { verb: 'đổi vai trò tài khoản', tone: 'info' },
  ROLE_CREATE: { verb: 'tạo vai trò', tone: 'pitch' },
  ROLE_UPDATE: { verb: 'sửa quyền của vai trò', tone: 'info' },
  ROLE_DELETE: { verb: 'xóa vai trò', tone: 'loss' },
};

/** The part of an email before the @, so a log line reads "minh đã khóa tài khoản …". */
export const shortName = (email?: string | null) => (email ? email.split('@')[0] : 'Không rõ');

/** Rows a CSV export fetches at most: the server caps a page at 1000. */
export const EXPORT_LIMIT = 1000;

/**
 * Saves rows as a CSV file Excel opens with Vietnamese intact (UTF-8 with a byte order mark).
 * Every cell is quoted, so commas, quotes and line breaks in names stay inside their cell.
 */
export const downloadCsv = (fileName: string, header: string[], rows: (string | number | null | undefined)[][]) => {
  const cell = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};
