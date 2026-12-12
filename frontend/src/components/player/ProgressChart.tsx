import React from 'react';
import { useNavigate } from 'react-router-dom';
import { replayPath, type PlayerProgress, type ProgressMetric } from '../../api/players';
import { formatDate } from '../../utils/playerProfile';

const W = 640;
const H = 260;
const PAD = { left: 44, right: 44, top: 30, bottom: 48 };
const PITCH = '#2E7D5B';
const INK = '#16201B';

const shorten = (name: string) => (name.length > 16 ? `${name.slice(0, 15)}…` : name);

/** One metric match by match, oldest first, with the level of the earlier matches as a dashed line. */
export const ProgressChart: React.FC<{
  metric: ProgressMetric;
  matches: PlayerProgress['matches'];
  label: string;
}> = ({ metric, matches, label }) => {
  const navigate = useNavigate();
  const points = metric.points.flatMap((p, i) => (p.rate == null ? [] : [{ ...p, rate: p.rate, i, match: matches[i] }]));
  const missing = metric.points.length - points.length;

  if (points.length === 0) {
    return <p className="text-sm text-ink/70 py-16 text-center">Chưa trận nào có đủ pha cầu loại này để tính.</p>;
  }

  // Zoomed to the data, in steps of 10, so a real change is visible.
  const values = [...points.map(p => p.rate), ...(metric.baseline ? [metric.baseline.rate] : [])];
  const low = Math.max(0, Math.floor((Math.min(...values) - 8) / 10) * 10);
  const high = Math.min(100, Math.ceil((Math.max(...values) + 8) / 10) * 10);
  const step = high - low > 50 ? 20 : 10;
  const ticks = Array.from({ length: Math.floor((high - low) / step) + 1 }, (_, i) => low + i * step);

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (matches.length === 1 ? innerW / 2 : 24 + ((innerW - 48) * i) / (matches.length - 1));
  const y = (rate: number) => PAD.top + innerH * (1 - (rate - low) / Math.max(1, high - low));
  const labelEvery = Math.ceil(matches.length / 6);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="group" aria-label={`${label} qua từng trận`}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={INK} strokeOpacity={0.08} />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill={INK} fillOpacity={0.6}>{t}%</text>
          </g>
        ))}
        {metric.baseline && matches.length > 1 && (
          <line x1={PAD.left} x2={W - PAD.right} y1={y(metric.baseline.rate)} y2={y(metric.baseline.rate)}
            stroke={INK} strokeOpacity={0.45} strokeDasharray="5 5" />
        )}
        {points.length > 1 && (
          <path d={points.map((p, k) => `${k === 0 ? 'M' : 'L'}${x(p.i)},${y(p.rate)}`).join(' ')}
            fill="none" stroke={PITCH} strokeWidth={2.5} strokeLinejoin="round" />
        )}
        {points.map(p => {
          const last = p.i === matches.length - 1;
          const open = () => navigate(replayPath(p.match));
          return (
            <g
              key={p.matchId}
              className="cursor-pointer group outline-none"
              onClick={open}
              onKeyDown={e => {
                if (e.key === 'Enter') open();
              }}
              tabIndex={0}
              role="link"
              aria-label={`${formatDate(p.match.matchDate)}, gặp ${p.match.opponent}: ${p.rate}% (${p.count}/${p.total}). Mở trận này`}
            >
              <title>{`${formatDate(p.match.matchDate)} gặp ${p.match.opponent}: ${p.count}/${p.total} pha (${p.rate}%). Bấm để xem lại trận.`}</title>
              <rect x={x(p.i) - 24} y={PAD.top - 20} width={48} height={innerH + 20} fill="transparent" />
              <circle cx={x(p.i)} cy={y(p.rate)} r={last ? 7 : 5} fill={last ? PITCH : '#fff'} stroke={PITCH} strokeWidth={2.5}
                className="group-hover:[stroke-width:5] group-focus-visible:[stroke-width:5]" />
              <text x={x(p.i)} y={y(p.rate) - 13} textAnchor="middle" fontSize={last ? 17 : 13} fontWeight={700} fill={INK}
                stroke="#fff" strokeWidth={4} paintOrder="stroke">
                {p.rate}%
              </text>
            </g>
          );
        })}
        {matches.map((m, i) => ((matches.length - 1 - i) % labelEvery === 0) && (
          <g key={m.matchId} fill={INK}>
            <text x={x(i)} y={H - 26} textAnchor="middle" fontSize={11} fontWeight={600}>{formatDate(m.matchDate)}</text>
            <text x={x(i)} y={H - 11} textAnchor="middle" fontSize={11} fillOpacity={0.65}>{shorten(m.opponent)}</text>
          </g>
        ))}
      </svg>
      <p className="text-xs text-ink/65 mt-2">
        {metric.baseline && matches.length > 1 && <>Nét đứt: mức chung các trận trước ({metric.baseline.rate}%). </>}
        Bấm vào một điểm để xem lại trận.
        {missing > 0 && <> {missing} trận không có điểm trên biểu đồ vì quá ít pha loại này.</>}
      </p>
    </div>
  );
};
