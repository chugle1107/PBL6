import React from 'react';
import type { PlayerProfile } from '../../api/players';
import { SIDE } from '../../utils/playerCompare';

const ALONG = 12;
const ACROSS = 6;
const W = 122;
const H = 268;

/** Where one player's shots land: the darker the yellow, the more shots fell in that cell. */
const Court: React.FC<{ profile: PlayerProfile; color: string }> = ({ profile, color }) => {
  const cells = profile.zones.landing;
  const max = Math.max(1, ...cells.map(c => c.count));
  return (
    <figure className="text-center">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[220px] mx-auto" role="img" aria-label={`Điểm rơi cầu của ${profile.name}`}>
        <rect width={W} height={H} fill="#1f6b4a" />
        {cells.map(c => (
          <rect
            key={`${c.along}-${c.across}`}
            x={(c.across * W) / ACROSS}
            y={(c.along * H) / ALONG}
            width={W / ACROSS}
            height={H / ALONG}
            fill="#FFD34D"
            fillOpacity={0.12 + (0.88 * c.count) / max}
          />
        ))}
        <g stroke="#fff" fill="none" strokeWidth="1">
          <rect x="1" y="1" width={W - 2} height={H - 2} />
          <path d={`M1 94H${W - 1}M1 174H${W - 1}M61 1V94M61 174V${H - 1}`} />
          <path d={`M0 ${H / 2}H${W}`} strokeWidth="3" />
        </g>
      </svg>
      <figcaption className="mt-2 font-semibold text-sm" style={{ color }}>
        {profile.name}
      </figcaption>
    </figure>
  );
};

export const CompareCourts: React.FC<{ a: PlayerProfile; b: PlayerProfile }> = ({ a, b }) => (
  <div className="flex flex-wrap justify-center gap-x-16 gap-y-8">
    <div className="w-[min(220px,42vw)]">
      <Court profile={a} color={SIDE.a.ink} />
    </div>
    <div className="w-[min(220px,42vw)]">
      <Court profile={b} color={SIDE.b.ink} />
    </div>
  </div>
);
