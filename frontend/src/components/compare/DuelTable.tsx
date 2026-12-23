import React from 'react';
import { SIDE } from '../../utils/playerCompare';

export interface DuelRow {
  key: string;
  label: string;
  a: number;
  b: number;
}

const Chip: React.FC<{ value: number; unit: string; wins: boolean; color: string }> = ({ value, unit, wins, color }) => (
  <span
    className={`inline-flex h-8 min-w-[3.75rem] items-center justify-center rounded-full font-score text-xl font-bold tabular-nums ${
      wins ? 'text-white' : 'text-ink/45'
    }`}
    style={wins ? { background: color } : undefined}
  >
    {value}
    {unit}
  </span>
);

/** Numbers only; whoever is better on a row gets the colour. lowerIsBetter turns it round (errors). */
export const DuelTable: React.FC<{ rows: DuelRow[]; unit?: string; lowerIsBetter?: boolean }> = ({
  rows,
  unit = '',
  lowerIsBetter = false,
}) => (
  <ul className="space-y-1.5">
    {rows.map(row => {
      const aWins = lowerIsBetter ? row.a < row.b : row.a > row.b;
      const bWins = lowerIsBetter ? row.b < row.a : row.b > row.a;
      return (
        <li key={row.key} className="grid grid-cols-[4.25rem_1fr_4.25rem] items-center text-center">
          <Chip value={row.a} unit={unit} wins={aWins} color={SIDE.a.ink} />
          <span className="text-sm text-ink">{row.label}</span>
          <Chip value={row.b} unit={unit} wins={bWins} color={SIDE.b.ink} />
        </li>
      );
    })}
  </ul>
);
