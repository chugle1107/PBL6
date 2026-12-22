import React from 'react';
import { RALLY_BUCKETS } from '../../utils/playerProfile';
import { SIDE, type RallyRow } from '../../utils/playerCompare';

const radius = (rate: number) => 9 * Math.sqrt(rate);

/** Two overlapping circles per rally length: the bigger the circle, the higher the share of rallies won. */
export const RallyBubbles: React.FC<{ rows: RallyRow[]; nameA: string; nameB: string }> = ({ rows, nameA, nameB }) => (
  <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
    {rows.map(row => {
      const info = RALLY_BUCKETS[row.bucket];
      const ra = row.a.rate == null ? 0 : radius(row.a.rate);
      const rb = row.b.rate == null ? 0 : radius(row.b.rate);
      return (
        <figure key={row.bucket} className="text-center">
          <svg viewBox="0 0 300 190" className="w-full max-w-[300px] mx-auto" role="img"
            aria-label={`${info.label}: ${nameA} thắng ${row.a.rate ?? 'chưa đủ dữ liệu'}%, ${nameB} thắng ${row.b.rate ?? 'chưa đủ dữ liệu'}%`}>
            {ra > 0 && <circle cx={150 - ra * 0.7} cy={95} r={ra} fill={SIDE.a.ink} fillOpacity=".88" style={{ mixBlendMode: 'multiply' }} />}
            {rb > 0 && <circle cx={150 + rb * 0.7} cy={95} r={rb} fill={SIDE.b.ink} fillOpacity=".88" style={{ mixBlendMode: 'multiply' }} />}
          </svg>
          <figcaption className="mt-1">
            <p className="text-sm font-semibold text-ink">
              {info.label.replace('trung bình', 'vừa')} <span className="font-normal text-ink/65">· {info.range.replace('10+ cú', 'từ 10 cú')}</span>
            </p>
            <p className="mt-0.5 flex items-baseline justify-center gap-3 font-score text-3xl font-bold tabular-nums">
              <span style={{ color: SIDE.a.ink }}>{row.a.rate == null ? '–' : `${row.a.rate}%`}</span>
              <span className="text-xs font-normal font-vn text-ink/50">thắng</span>
              <span style={{ color: SIDE.b.ink }}>{row.b.rate == null ? '–' : `${row.b.rate}%`}</span>
            </p>
            <p className="text-[11px] text-ink/60 tabular-nums">
              {row.a.rallies} pha · {row.b.rallies} pha
            </p>
          </figcaption>
        </figure>
      );
    })}
  </div>
);
