import type { RallyData } from '../types/replay';

/**
 * The rally winner as the side the player started the match on (game 1), so UPPER/LOWER keep naming the same
 * player in every game. The AI's winnerSide is the court half, and players change ends between games.
 */
export const winnerByStartingSide = (rally: RallyData, upperPlayer: string): string => {
  if (!rally.winnerPlayer) return rally.winnerSide;
  return (rally.winnerPlayer === 'PLAYER_A') === (upperPlayer === 'PLAYER_A') ? 'UPPER' : 'LOWER';
};

/** "21-15" in player A-B order when the backend split the games, else the stored per-side text. */
export const rallyScoreText = (rally: RallyData) =>
  rally.scoreA != null && rally.scoreB != null
    ? `${rally.scoreA}-${rally.scoreB}`
    : rally.scoreText || `${rally.scoreUpper}-${rally.scoreLower}`;

/**
 * True for a rally of the match: not warm-up or post-match play the AI picked up, and not a let or a rally the
 * video cuts short (no point won). A rally still waiting for its winner while the AI streams is kept, and so is
 * one whose winner the scoreboard did not show. Same rule as countsInMatch in the backend.
 */
export const isShownRally = (rally: RallyData): boolean => {
  if (rally.afterMatch || rally.beforeMatch) return false;
  const side = rally.winnerSide;
  return !side || side === 'UPPER' || side === 'LOWER' || Boolean(rally.winnerPlayer) || Boolean(rally.winnerUncertain);
};

/** More rallies than this after the last scoreboard reading: the AI lost the scoreboard and counted on by itself. */
const MAX_UNREAD_TAIL = 10;

/** Whether the scores come from the video's scoreboard to the end, rather than (partly) from the AI's own count. */
export const isScoreFromScoreboard = (rallies: RallyData[]) => {
  const read = rallies.filter(isShownRally).map(r => Boolean(r.winReason?.toLowerCase().startsWith('ocr_confirmed')));
  const last = read.lastIndexOf(true);
  return last >= 0 && read.length - 1 - last <= MAX_UNREAD_TAIL;
};
