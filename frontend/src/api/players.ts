import apiClient from './client';

export interface PlayerRadar {
  attack: number | null;
  defense: number | null;
  netControl: number | null;
  shotVariety: number | null;
  consistency: number | null;
  pace: number | null;
}

export interface PlayerSummary {
  name: string;
  matchCount: number;
  analyzedMatchCount: number;
  lastMatchDate: string | null;
  ralliesWon: number;
  ralliesLost: number;
  totalShots: number;
  /** Null when the player has too few strokes for a style. */
  radar: PlayerRadar | null;
  playstyle: string | null;
}

export interface LabelCount {
  label: string;
  count: number;
}

export interface StrokeStat {
  stroke: string;
  total: number;
  /** The player's shot ended a rally they won. */
  winners: number;
  /** The player's shot ended a rally they lost. */
  errors: number;
}

export interface ZoneCell {
  /** 0..11 from the far baseline; the player is always on 6..11. */
  along: number;
  /** 0..5 across the court. */
  across: number;
  count: number;
}

export interface PlayerMatchEntry {
  matchId: number;
  title: string | null;
  matchDate: string | null;
  status: string;
  owned: boolean;
  analyzed: boolean;
  side: 'UPPER' | 'LOWER';
  opponent: string;
  shots: number;
  ralliesWon: number;
  ralliesLost: number;
  avgDistanceMeters: number | null;
  playstyle: string | null;
  radar: PlayerRadar | null;
}

export interface PlayerProfile {
  name: string;
  matchCount: number;
  analyzedMatchCount: number;
  firstMatchDate: string | null;
  lastMatchDate: string | null;
  totals: { shots: number; ralliesWon: number; ralliesLost: number; avgDistanceMeters: number | null };
  radar: PlayerRadar;
  playstyles: LabelCount[];
  strokes: StrokeStat[];
  handSides: Record<string, number>;
  rallyLength: Array<{ bucket: 'SHORT' | 'MEDIUM' | 'LONG'; won: number; lost: number }>;
  concededBy: LabelCount[];
  zones: { position: ZoneCell[]; landing: ZoneCell[]; conceded: ZoneCell[] };
  opponents: Array<{ name: string; matches: number; ralliesWon: number; ralliesLost: number }>;
  matches: PlayerMatchEntry[];
}

export const fetchPlayers = async (search: string): Promise<PlayerSummary[]> => {
  const res = await apiClient.get<PlayerSummary[]>('/players', { params: search.trim() ? { search: search.trim() } : {} });
  return res.data;
};

export const fetchPlayerProfile = async (name: string): Promise<PlayerProfile> => {
  const res = await apiClient.get<PlayerProfile>('/players/profile', { params: { name } });
  return res.data;
};

export type TrainingTrend = 'IMPROVING' | 'WORSENING' | 'STABLE' | 'NOT_ENOUGH_DATA';

export interface TrainingFocus {
  key: string;
  /** ERROR: the player's own last shot lost the point; CONCEDED: the opponent won it with this stroke. */
  kind: 'ERROR' | 'CONCEDED';
  stroke: string;
  count: number;
  /** Percent of all lost points. */
  share: number;
  trend: TrainingTrend;
  baselineRate: number | null;
  latestRate: number | null;
  matches: Array<{
    matchId: number;
    title: string | null;
    matchDate: string | null;
    opponent: string;
    owned: boolean;
    lost: number;
    count: number;
    /** Percent of that match's lost points; null when too few points were lost to judge. */
    rate: number | null;
  }>;
  clips: Array<{ matchId: number; owned: boolean; opponent: string; seconds: number }>;
}

export interface TrainingFocusData {
  player: string;
  matchesAnalyzed: number;
  pointsLost: number;
  focuses: TrainingFocus[];
}

export const fetchTrainingFocus = async (name: string): Promise<TrainingFocusData> => {
  const res = await apiClient.get<TrainingFocusData>('/players/training-focus', { params: { name } });
  return res.data;
};

export type ProgressMetricKey = 'WIN_RATE' | 'OWN_ERRORS' | 'WINNERS' | 'SHORT_RALLIES' | 'LONG_RALLIES' | 'STROKE';

export interface ProgressShare {
  count: number;
  total: number;
  /** 0..100 */
  rate: number;
}

export interface ProgressMetric {
  key: ProgressMetricKey;
  /** Set when key is STROKE. */
  stroke: string | null;
  higherIsBetter: boolean;
  /** STABLE also covers a change small enough to be chance. */
  trend: TrainingTrend;
  /** The earlier matches pooled. */
  baseline: ProgressShare | null;
  latest: ProgressShare | null;
  /** Same order as the matches; rate is null when that match has too few of these rallies. */
  points: Array<{ matchId: number; count: number; total: number; rate: number | null }>;
}

export interface PlayerProgress {
  player: string;
  opponent: string | null;
  rivals: Array<{ name: string; matches: number }>;
  /** Oldest first. */
  matches: Array<{ matchId: number; title: string | null; matchDate: string | null; opponent: string; owned: boolean }>;
  skippedMatches: number;
  metrics: ProgressMetric[];
}

export const fetchPlayerProgress = async (name: string, opponent?: string): Promise<PlayerProgress> => {
  const res = await apiClient.get<PlayerProgress>('/players/progress', { params: opponent ? { name, opponent } : { name } });
  return res.data;
};

/** Route of a player's profile page. */
export const playerPath = (name: string) => `/players/${encodeURIComponent(name.trim())}`;

/** Owners open their own replay (full video); everyone else the public one. */
export const replayPath = (match: Pick<PlayerMatchEntry, 'matchId' | 'owned'>) =>
  match.owned ? `/matches/${match.matchId}/replay` : `/public-matches/${match.matchId}/replay`;
