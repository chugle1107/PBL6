import React from 'react';
import { SIDE, type StrokeRow } from '../../utils/playerCompare';
import { strokeLabel } from '../../utils/strokeLabels';

/** Shuttle that points at its target: the head is on the side it flies to. */
const Shuttle: React.FC<{ color: string }> = ({ color }) => (
  <svg width="30" height="20" viewBox="0 0 30 20" aria-hidden>
    <path d="M26 10L4 1Q0 10 4 19Z" fill={color} fillOpacity=".3" stroke={color} strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M26 10H6" stroke={color} strokeWidth="1.2" />
    <circle cx="26" cy="10" r="4" fill={color} />
  </svg>
);

const ROW_HEIGHT = 56;

/**
 * One row per stroke: both rates at the edges, and a shuttle that flies from the net towards whoever
 * has the higher rate; the further it flies, the bigger the gap.
 */
export const ShuttleRows: React.FC<{ rows: StrokeRow[]; nameA: string; nameB: string }> = ({ rows, nameA, nameB }) => {
  const reach = Math.max(6, ...rows.map(r => Math.abs(r.a - r.b)));
  return (
    <ul className="relative">
      {rows.map(row => {
        const diff = row.a - row.b;
        const toA = diff > 0;
        const color = diff === 0 ? '#8a968f' : toA ? SIDE.a.ink : SIDE.b.ink;
        const x = 50 - (diff / reach) * 40; // % of the track; the net is at 50
        const label = strokeLabel(row.stroke);
        return (
          <li
            key={row.stroke}
            className="grid grid-cols-[3.25rem_1fr_3.25rem] sm:grid-cols-[4.5rem_1fr_4.5rem] items-start"
            style={{ height: ROW_HEIGHT }}
          >
            <span className="sr-only">
              {label}: {nameA} {row.a}%, {nameB} {row.b}%
            </span>
            <span
              aria-hidden
              className="font-score text-2xl sm:text-3xl font-bold tabular-nums pt-1"
              style={{ color: SIDE.a.ink, opacity: diff >= 0 ? 1 : 0.4 }}
            >
              {row.a}%
            </span>
            <div className="relative h-full" aria-hidden>
              <span className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 rounded bg-ink" />
              {diff !== 0 && (
                <>
                  <svg className="absolute left-0 top-0 w-full" height="36" viewBox="0 0 100 36" preserveAspectRatio="none">
                    <path
                      d={`M50 26Q${(50 + x) / 2} -4 ${x} 18`}
                      fill="none"
                      stroke={color}
                      strokeWidth="2"
                      strokeDasharray="2 6"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  <span
                    className="absolute top-[8px]"
                    style={{ left: `${x}%`, transform: toA ? 'translateX(0)' : 'translateX(-100%)' }}
                  >
                    <span className="block" style={{ transform: toA ? 'scaleX(-1)' : undefined }}>
                      <Shuttle color={color} />
                    </span>
                  </span>
                </>
              )}
              {diff === 0 && <span className="absolute left-1/2 top-[18px] h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#8a968f]" />}
              <span
                className={`absolute top-[38px] text-xs text-ink/65 whitespace-nowrap ${
                  diff >= 0 ? 'left-1/2 ml-2' : 'right-1/2 mr-2'
                }`}
              >
                {label}
              </span>
            </div>
            <span
              aria-hidden
              className="font-score text-2xl sm:text-3xl font-bold tabular-nums pt-1 text-right"
              style={{ color: SIDE.b.ink, opacity: diff <= 0 ? 1 : 0.4 }}
            >
              {row.b}%
            </span>
          </li>
        );
      })}
    </ul>
  );
};
