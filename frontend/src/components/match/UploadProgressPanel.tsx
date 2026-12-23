import React, { useEffect, useState } from 'react';
import type { UploadProgress } from '../../api/matches';
import { humanMinutes } from '../../utils/matchLabels';

const SLOW_MS = 8_000;

const decimal = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const megabytes = (bytes: number) => decimal.format(bytes / (1024 * 1024));

/** One decimal below 10%, so a large file on a slow line visibly moves instead of sitting at 0%. */
const percentText = (percent: number) => (percent < 10 ? decimal.format(Math.floor(percent * 10) / 10) : String(Math.floor(percent)));

/** Seconds in steps of 5 for the last minute, so the text does not flicker. */
const timeLeft = (seconds: number) => (seconds < 60 ? `${Math.max(5, Math.ceil(seconds / 5) * 5)} giây` : humanMinutes(seconds));

interface Props {
  status: 'presigning' | 'uploading' | 'verifying' | 'error';
  progress: UploadProgress;
}

export const UploadProgressPanel: React.FC<Props> = ({ status, progress }) => {
  const { loaded, total, bytesPerSecond } = progress;
  const percent = total > 0 ? Math.min(100, (loaded * 100) / total) : 0;
  const allSent = total > 0 && loaded >= total;
  const sending = status === 'uploading' && !allSent;

  // No bytes for a while: say so, as the speed and the time left no longer hold.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!sending) return;
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [sending, loaded]);

  const title =
    status === 'error' ? 'Tải lên bị gián đoạn'
    : status === 'presigning' ? 'Đang chuẩn bị tải lên…'
    : status === 'verifying' ? 'Đang kiểm tra video…'
    : allSent ? 'Đã gửi hết, đang chờ kho lưu trữ xác nhận…'
    : loaded === 0 ? 'Đang kết nối tới kho lưu trữ…'
    : 'Đang tải video lên';

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-ink" role="status">{title}</span>
        {loaded > 0 && status !== 'verifying' && !allSent && (
          <span className="font-score text-2xl font-bold text-ink tabular-nums leading-none">{percentText(percent)}%</span>
        )}
      </div>
      <div
        className="relative w-full h-2.5 rounded-full bg-ink/10 overflow-hidden"
        role="progressbar"
        aria-label="Tiến độ tải video lên"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(percent)}
      >
        <div
          className={`h-full transition-[width] duration-300 rounded-full ${status === 'error' ? 'bg-loss' : 'bg-pitch'}`}
          style={{ width: `${Math.max(2, percent)}%` }}
        />
        {status !== 'error' && (
          <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent)] animate-[shimmer_1.8s_infinite] bg-[length:40%_100%] bg-no-repeat" aria-hidden />
        )}
      </div>
      {loaded > 0 && (sending || status === 'error') && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink/70 tabular-nums">
          <span>Đã gửi {megabytes(loaded)} / {megabytes(total)} MB</span>
          {sending && (slow ? (
            <span className="text-ink">Mạng đang chậm, vẫn đang chờ…</span>
          ) : bytesPerSecond > 0 && (
            <>
              <span>{megabytes(bytesPerSecond)} MB/s</span>
              <span>Còn khoảng {timeLeft((total - loaded) / bytesPerSecond)}</span>
            </>
          ))}
        </p>
      )}
    </div>
  );
};
