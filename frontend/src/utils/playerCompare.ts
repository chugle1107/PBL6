import type { PlayerMatchEntry, PlayerProfile, PlayerRadar } from '../api/players';
import { winRate } from './playerProfile';

/** Colours of the two sides: darker on paper, lighter on the court-green hero. */
export const SIDE = {
  a: { ink: '#0B7285', onMat: '#6FE0E8' },
  b: { ink: '#8E2F62', onMat: '#F39AC4' },
} as const;

/** A stroke class needs this many shots from each player before a rate is compared. */
export const MIN_STROKES = 10;
/** A rally-length group needs this many decided rallies. */
export const MIN_RALLIES = 4;

const STROKE_ORDER = ['SMASH', 'NET_ATTACK', 'NET_SHOT', 'LIFT', 'DROP', 'CLEAR', 'DRIVE', 'PUSH'];

const sameName = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();

export interface StrokeRow {
  stroke: string;
  a: number;
  b: number;
}

/**
 * Share of each stroke class that ended a rally the player won (winners) or lost (errors), for the classes
 * both players hit often enough. Serves are left out: they hardly ever end a rally.
 */
export const strokeRows = (a: PlayerProfile, b: PlayerProfile, field: 'winners' | 'errors'): StrokeRow[] =>
  STROKE_ORDER.flatMap(stroke => {
    const x = a.strokes.find(s => s.stroke === stroke);
    const y = b.strokes.find(s => s.stroke === stroke);
    if (!x || !y || x.total < MIN_STROKES || y.total < MIN_STROKES) return [];
    return [{ stroke, a: Math.round((100 * x[field]) / x.total), b: Math.round((100 * y[field]) / y.total) }];
  });

export interface RallySide {
  rate: number | null;
  rallies: number;
}

export interface RallyRow {
  bucket: 'SHORT' | 'MEDIUM' | 'LONG';
  a: RallySide;
  b: RallySide;
}

const rallySide = (p: PlayerProfile, bucket: RallyRow['bucket']): RallySide => {
  const found = p.rallyLength.find(r => r.bucket === bucket);
  const rallies = found ? found.won + found.lost : 0;
  return { rate: found && rallies >= MIN_RALLIES ? winRate(found.won, found.lost) : null, rallies };
};

export const rallyRows = (a: PlayerProfile, b: PlayerProfile): RallyRow[] =>
  (['SHORT', 'MEDIUM', 'LONG'] as const).map(bucket => ({ bucket, a: rallySide(a, bucket), b: rallySide(b, bucket) }));

export interface StyleRow {
  key: string;
  label: string;
  a: number;
  b: number;
}

const STYLE_ORDER: Array<{ key: keyof PlayerRadar; label: string }> = [
  { key: 'attack', label: 'Tấn công' },
  { key: 'pace', label: 'Tốc độ' },
  { key: 'defense', label: 'Phòng thủ' },
  { key: 'netControl', label: 'Khống chế lưới' },
  { key: 'shotVariety', label: 'Đa dạng' },
  { key: 'consistency', label: 'Ổn định' },
];

export const styleRows = (a: PlayerProfile, b: PlayerProfile): StyleRow[] =>
  STYLE_ORDER.flatMap(axis => {
    const x = a.radar[axis.key];
    const y = b.radar[axis.key];
    return x == null || y == null ? [] : [{ key: axis.key, label: axis.label, a: x, b: y }];
  });

export interface HeadToHead {
  /** Rallies won by the first player and by the second, over every analysed match between them. */
  won: number;
  lost: number;
  matches: PlayerMatchEntry[];
}

/** What the first player's profile says about the matches against the second; null when they never met. */
export const headToHead = (a: PlayerProfile, b: PlayerProfile): HeadToHead | null => {
  const record = a.opponents.find(o => sameName(o.name, b.name));
  const matches = a.matches.filter(m => m.analyzed && sameName(m.opponent, b.name));
  if (!record || matches.length === 0) return null;
  return { won: record.ralliesWon, lost: record.ralliesLost, matches };
};

/** True when every opponent of the player in the analysed matches is the other one. */
export const metOnlyOther = (p: PlayerProfile, other: PlayerProfile) =>
  p.opponents.length === 1 && sameName(p.opponents[0].name, other.name);

export const rallyWinRate = (p: PlayerProfile) => winRate(p.totals.ralliesWon, p.totals.ralliesLost);
