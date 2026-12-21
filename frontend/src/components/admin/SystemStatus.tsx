import React from 'react';
import type { SystemHealth } from '../../types/admin';
import { formatSpan, numberFormat, timeAgo } from './adminFormat';

export type WorkerState = 'unknown' | 'broker' | 'off' | 'busy' | 'ready';

/** What the AI worker can do right now, read from the queue it listens on. */
export const workerState = (h: SystemHealth | null): WorkerState => {
  if (!h) return 'unknown';
  if (!h.brokerReachable) return 'broker';
  if (!h.aiQueue || h.aiQueue.consumers === 0) return 'off';
  if (h.runningAnalyses > 0 || h.queuedAnalyses > 0) return 'busy';
  return 'ready';
};

const LAMP: Record<WorkerState, { lamp: string; glow: boolean; title: string }> = {
  unknown: { lamp: 'bg-white/30', glow: false, title: 'Đang kiểm tra máy phân tích' },
  broker: { lamp: 'bg-[#F27A73]', glow: false, title: 'Mất kết nối hàng đợi' },
  off: { lamp: 'bg-[#F27A73]', glow: false, title: 'Máy phân tích AI đang tắt' },
  busy: { lamp: 'bg-[#F5A65B]', glow: true, title: 'Máy phân tích đang làm việc' },
  ready: { lamp: 'bg-[#6FCF97]', glow: true, title: 'Máy phân tích sẵn sàng' },
};

/** The sentence under the title: what the state means for users, and what to do about it. */
const explain = (state: WorkerState, h: SystemHealth | null) => {
  if (!h) return 'Đang hỏi hàng đợi RabbitMQ…';
  const waiting = h.queuedAnalyses;
  switch (state) {
    case 'broker':
      return 'Máy chủ web không gọi được RabbitMQ, nên không gửi được việc mới cho máy phân tích. Kiểm tra CloudAMQP.';
    case 'off':
      return waiting > 0
        ? `${numberFormat.format(waiting)} trận đang chờ và sẽ không chạy cho đến khi bật lại worker GPU.`
        : 'Không có worker nào nghe hàng đợi. Trận gửi phân tích lúc này sẽ nằm chờ.';
    case 'busy':
      return h.runningAnalyses > 0
        ? `Đang phân tích ${numberFormat.format(h.runningAnalyses)} trận${waiting ? `, ${numberFormat.format(waiting)} trận xếp hàng sau` : ''}.`
        : `${numberFormat.format(waiting)} trận đang chờ đến lượt.`;
    default:
      return h.lastWorkerActivityAt ? `Không có việc đang chờ. Lần làm việc gần nhất ${timeAgo(h.lastWorkerActivityAt)}.` : 'Không có việc đang chờ.';
  }
};

/**
 * The bottom row of the ink scoreboard: a lamp for the GPU worker, like the on-air light of a broadcast,
 * then the figures that say whether users are waiting and how long an analysis takes.
 */
export const SystemStatus: React.FC<{ health: SystemHealth | null; error: string | null }> = ({ health, error }) => {
  const state = error ? 'broker' : workerState(health);
  const lamp = LAMP[state];
  const media = health?.mediaQueue;

  const figures: { label: string; value: string; hint?: string }[] = health
    ? [
        {
          label: 'Đang chờ',
          value: numberFormat.format(health.queuedAnalyses),
          hint: health.oldestQueuedAt ? `lâu nhất từ ${timeAgo(health.oldestQueuedAt)}` : 'không ai phải chờ',
        },
        {
          label: 'Một trận mất',
          value: health.medianAnalysisSeconds ? formatSpan(health.medianAnalysisSeconds) : '–',
          hint: health.medianSecondsPerVideoMinute
            ? `${formatSpan(health.medianSecondsPerVideoMinute)} cho mỗi phút video`
            : 'chưa đủ dữ liệu 30 ngày',
        },
        {
          label: 'Máy dựng highlight',
          value: !health.brokerReachable ? '–' : media && media.consumers > 0 ? 'Bật' : 'Tắt',
          hint: media && media.messages > 0 ? `${numberFormat.format(media.messages)} video đang chờ dựng` : 'không có video chờ dựng',
        },
      ]
    : [];

  return (
    <div className="border-t border-white/10 grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)]">
      <div className="flex items-start gap-3.5 px-5 py-4" role="status" aria-live="polite">
        <span className="relative mt-1.5 flex w-3 h-3 shrink-0" aria-hidden>
          {lamp.glow && <span className={`absolute inset-0 rounded-full ${lamp.lamp} opacity-60 animate-ping`} />}
          <span className={`relative w-3 h-3 rounded-full ${lamp.lamp}`} />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-white">{lamp.title}</p>
          <p className="mt-0.5 text-sm text-white/70 leading-relaxed">{error ?? explain(state, health)}</p>
        </div>
      </div>
      {figures.length > 0 && (
        <dl className="grid grid-cols-3 divide-x divide-white/10 border-t lg:border-t-0 lg:border-l border-white/10">
          {figures.map((f) => (
            <div key={f.label} className="px-5 py-4 min-w-0">
              <dt className="text-xs text-white/60">{f.label}</dt>
              <dd className="mt-1 text-lg font-semibold text-white leading-tight truncate">{f.value}</dd>
              {f.hint && <dd className="mt-0.5 text-xs text-white/55 truncate" title={f.hint}>{f.hint}</dd>}
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};
