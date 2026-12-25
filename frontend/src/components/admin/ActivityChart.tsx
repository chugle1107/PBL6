import React, { useState } from 'react';
import type { TrendDay } from '../../types/admin';
import { numberFormat } from './adminFormat';

type Metric = keyof Omit<TrendDay, 'date'>;

/**
 * One row per measure, all on the same day axis (small multiples): each row has its own scale, so a quiet
 * measure is not flattened by a busy one, and pointing at a day lights that day in every row at once.
 * One colour per row, so colour never has to tell the rows apart; failures alone wear the loss red.
 */
const ROWS: { key: Metric; label: string; bar: string }[] = [
  { key: 'newMatches', label: 'Trận mới', bar: 'bg-pitch' },
  { key: 'completedAnalyses', label: 'Phân tích xong', bar: 'bg-pitch' },
  { key: 'failedAnalyses', label: 'Phân tích lỗi', bar: 'bg-loss' },
  { key: 'newUsers', label: 'Người dùng mới', bar: 'bg-pa' },
  { key: 'coachQuestions', label: 'Câu hỏi cho Coach', bar: 'bg-pa' },
];

const dayMonth = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
};

const longDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' });

export const ActivityChart: React.FC<{ series: TrendDay[]; showTable: boolean }> = ({ series, showTable }) => {
  const [active, setActive] = useState<number | null>(null);
  const n = series.length;
  const day = active !== null ? series[active] : null;
  const totals = Object.fromEntries(ROWS.map((r) => [r.key, series.reduce((s, d) => s + d[r.key], 0)])) as Record<Metric, number>;
  const peaks = Object.fromEntries(ROWS.map((r) => [r.key, Math.max(0, ...series.map((d) => d[r.key]))])) as Record<Metric, number>;

  // Axis ticks: the first day, today, and a few between, never so many they collide.
  const tickEvery = n > 14 ? 7 : n > 7 ? 2 : 1;
  const ticks = series.map((_, i) => ((n - 1 - i) % tickEvery === 0 ? i : -1)).filter((i) => i >= 0);

  if (showTable) {
    return (
      <div className="overflow-x-auto max-h-[22rem] overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-sheet text-xs text-ink/60">
            <tr className="border-b border-ink/10">
              <th className="px-4 py-2 text-left font-medium">Ngày</th>
              {ROWS.map((r) => (
                <th key={r.key} className="px-4 py-2 text-right font-medium whitespace-nowrap">
                  {r.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...series].reverse().map((d) => (
              <tr key={d.date} className="border-b border-ink/5 last:border-0">
                <td className="px-4 py-1.5 text-ink/70 tabular-nums">{dayMonth(d.date)}</td>
                {ROWS.map((r) => (
                  <td key={r.key} className={`px-4 py-1.5 text-right tabular-nums ${d[r.key] ? 'text-ink' : 'text-ink/35'}`}>
                    {d[r.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const move = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setActive((i) => {
      const from = i ?? n - 1;
      return Math.min(n - 1, Math.max(0, from + (event.key === 'ArrowLeft' ? -1 : 1)));
    });
  };

  return (
    <div className="px-5 pb-4">
      {/* What the figures on the left are: the period's totals, or the day being pointed at. */}
      <p className="h-6 text-sm text-ink/70" aria-live="polite">
        {day ? <span className="font-medium text-ink capitalize">{longDay(day.date)}</span> : `Tổng ${n} ngày, đến hôm nay`}
      </p>

      <div className="grid grid-cols-[9.5rem_1fr] sm:grid-cols-[11rem_1fr] gap-x-4">
        <div>
          {ROWS.map((r) => (
            <div key={r.key} className="h-12 flex flex-col justify-end pb-1.5 border-b border-transparent">
              <span className="text-xs text-ink/65 truncate">{r.label}</span>
              <span className="flex items-baseline gap-2">
              <span className={`text-xl font-semibold leading-tight ${r.key === 'failedAnalyses' && (day ? day[r.key] : totals[r.key]) > 0 ? 'text-loss' : 'text-ink'}`}>
                {numberFormat.format(day ? day[r.key] : totals[r.key])}
              </span>
              {peaks[r.key] > 0 && <span className="text-[11px] text-ink/55 tabular-nums" title="Ngày cao nhất trong kỳ">đỉnh {peaks[r.key]}</span>}
              </span>
            </div>
          ))}
        </div>

        <div
          className="relative min-w-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-pitch/40"
          tabIndex={0}
          role="group"
          aria-label={`Hoạt động ${n} ngày qua. Dùng phím mũi tên trái phải để xem từng ngày.`}
          onKeyDown={move}
          onFocus={() => setActive((i) => i ?? n - 1)}
          onBlur={() => setActive(null)}
          onMouseLeave={() => setActive(null)}
        >
          {ROWS.map((r) => {
            const peak = peaks[r.key];
            return (
              <div key={r.key} className="relative h-12 flex items-end gap-[2px] border-b border-ink/10" aria-hidden>
                {series.map((d, i) => {
                  const v = d[r.key];
                  const h = peak ? Math.max((v / peak) * 100, v ? 6 : 0) : 0;
                  return (
                    <span key={d.date} className="flex-1 h-[calc(100%-6px)] flex items-end">
                      <span
                        className={`w-full rounded-t-[3px] transition-opacity ${r.bar} ${active !== null && active !== i ? 'opacity-30' : ''}`}
                        style={{ height: `${h}%` }}
                      />
                    </span>
                  );
                })}
              </div>
            );
          })}

          {/* Hit columns across every row, wider than the bars, so a day is easy to land on. */}
          <div className="absolute inset-0 flex">
            {series.map((d, i) => (
              <span key={d.date} className="flex-1" onMouseEnter={() => setActive(i)} />
            ))}
          </div>

          <div className="relative h-6 mt-1 text-[11px] text-ink/55 tabular-nums" aria-hidden>
            {ticks.map((i) => (
              // The last tick hugs the right edge instead of hanging past it.
              <span
                key={i}
                className={`absolute whitespace-nowrap ${i === n - 1 ? 'right-0' : '-translate-x-1/2'}`}
                style={i === n - 1 ? undefined : { left: `${((i + 0.5) / n) * 100}%` }}
              >
                {i === n - 1 ? 'Hôm nay' : dayMonth(series[i].date)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
