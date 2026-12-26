package com.badminton.service.highlight;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Scores rallies for a highlight reel and picks a default cut. Pure logic over {@link RallyFacts}, so the rules
 * can be tested without a database. Scores come from the AI, which can miss a point, so a rule only adds weight
 * and never excludes a rally on its own.
 */
public final class HighlightSelector {

    /** Seconds kept before the serve and after the last hit, so a clip does not start or end mid-action. */
    public static final double PRE_ROLL_SECONDS = 1.0;
    public static final double POST_ROLL_SECONDS = 2.0;

    /** The default cut aims for a short reel; the owner can add rallies up to the hard limits. */
    static final double TARGET_REEL_SECONDS = 120.0;
    /** The most points the AI may have counted from warm-up play before it first reads the scoreboard. */
    static final int MAX_WARM_UP_POINTS = 6;
    /** A count back at this many points or fewer, after a near-complete game, is the AI starting the next game. */
    static final int RESTARTED_COUNT_POINTS = 5;
    static final int MIN_GAME_POINTS_BEFORE_RESTART = 20;
    /** The pause between games is 2 minutes; a longer one with only a few rallies left is the end of the match. */
    static final double MATCH_END_GAP_SECONDS = 300.0;
    static final int MAX_AFTER_MATCH_RALLIES = 6;
    static final int TARGET_CLIPS = 12;
    /** The reel must stay under the storage file cap (50 MB on Supabase); 3 minutes at 720p fits. */
    public static final double MAX_REEL_SECONDS = 180.0;
    public static final int MAX_CLIPS = 20;

    /** Below this a rally is only a filler, not worth suggesting. */
    static final int MIN_SUGGESTED_SCORE = 20;
    /** Suggested even below the bar, so the owner never starts from an empty selection. */
    static final int MIN_SUGGESTED_CLIPS = 3;
    /** Rally boundaries outside this range are almost always segmentation errors. */
    static final double MIN_RALLY_SECONDS = 2.0;
    static final double MAX_RALLY_SECONDS = 90.0;

    private static final Set<String> FINISHING_STROKES = Set.of("SMASH", "NET_ATTACK");


    private HighlightSelector() {
    }

    /** One rally as stored: scores are the AI's running count per court side, after the rally. */
    public record RallyFacts(
            long rallyId,
            int rallyNumber,
            double startTime,
            double endTime,
            int totalStrokes,
            String winnerSide,
            int scoreUpper,
            int scoreLower,
            String endStroke,
            String endHitterSide,
            boolean complete,
            String winReason
    ) {
        public RallyFacts(long rallyId, int rallyNumber, double startTime, double endTime, int totalStrokes,
                          String winnerSide, int scoreUpper, int scoreLower, String endStroke, String endHitterSide,
                          boolean complete) {
            this(rallyId, rallyNumber, startTime, endTime, totalStrokes, winnerSide, scoreUpper, scoreLower,
                    endStroke, endHitterSide, complete, null);
        }

        /** The scoreboard showed who won this rally, so the winner is not a guess from the last stroke. */
        public boolean scoreboardConfirmed() {
            return winReason != null && winReason.toLowerCase(java.util.Locale.ROOT).startsWith("ocr_confirmed");
        }
    }

    /** Scores are per player (A and B of the match) within the game, before the rally was played. */
    public record Candidate(
            long rallyId,
            int rallyNumber,
            double startTime,
            double endTime,
            double clipStart,
            double clipEnd,
            int totalStrokes,
            String winnerSide,
            int gameNumber,
            int scoreABefore,
            int scoreBBefore,
            int score,
            String label,
            List<String> reasons,
            boolean suggested
    ) {
        public double clipDuration() {
            return clipEnd - clipStart;
        }
    }

    /**
     * Where the rally stands in the match: game number, the per-player score before and after it, who won it
     * and whether player A was on the upper half of the court while it was played. afterMatch marks a rally
     * played once a player had already won two games: the AI picked up play after the match (warm-down,
     * replays), so it belongs to no game. beforeMatch marks a rally the AI picked up before play started
     * (warm-up, introductions): the first scoreboard reading showed fewer points than rallies counted so far.
     */
    public record GameContext(int game, int aBefore, int bBefore, int aAfter, int bAfter, boolean aWon, boolean bWon,
                              boolean aOnUpper, boolean afterMatch, boolean beforeMatch, boolean winnerUncertain) {

        public GameContext(int game, int aBefore, int bBefore, int aAfter, int bAfter, boolean aWon, boolean bWon,
                           boolean aOnUpper, boolean afterMatch, boolean beforeMatch) {
            this(game, aBefore, bBefore, aAfter, bAfter, aWon, bWon, aOnUpper, afterMatch, beforeMatch, false);
        }

        /**
         * The AI named a winner but the score did not move: the rally is not counted as a point (no winner),
         * and winnerUncertain tells the Replay to show it as "chưa chắc" instead of a won or lost point.
         */
        GameContext withoutPoint() {
            return new GameContext(game, aBefore, bBefore, aBefore, bBefore, false, false, aOnUpper, afterMatch,
                    beforeMatch, true);
        }

        GameContext startingFrom(int a, int b) {
            return new GameContext(game, a, b, aAfter, bAfter, aWon, bWon, aOnUpper, afterMatch, beforeMatch,
                    winnerUncertain);
        }

        /** True when the rally is not part of the match score: picked up before or after the match. */
        public boolean outsideMatch() {
            return afterMatch || beforeMatch;
        }
    }

    /**
     * The game and per-player score when the video starts. The AI counts from 0-0 when it cannot read the
     * scoreboard, so a clip that starts mid-game needs the owner to give the real starting score.
     */
    public record Start(int game, int scoreA, int scoreB) {
        public static final Start NONE = new Start(1, 0, 0);

        public static Start of(Integer game, Integer scoreA, Integer scoreB) {
            return new Start(game != null && game >= 1 && game <= 3 ? game : 1,
                    scoreA != null && scoreA >= 0 ? scoreA : 0,
                    scoreB != null && scoreB >= 0 ? scoreB : 0);
        }
    }

    /**
     * All usable rallies in rally order, each scored and labelled; the default cut is marked suggested.
     *
     * @param videoDuration     seconds, or null when unknown; clips are clamped to it
     * @param upperIsPlayerA    who was on the upper half of the court when the video starts
     */
    public static List<Candidate> rank(List<RallyFacts> rallies, Double videoDuration, boolean upperIsPlayerA) {
        return rank(rallies, videoDuration, upperIsPlayerA, Start.NONE);
    }

    public static List<Candidate> rank(List<RallyFacts> rallies, Double videoDuration, boolean upperIsPlayerA,
                                       Start start) {
        List<RallyFacts> ordered = new ArrayList<>(rallies);
        ordered.sort(Comparator.comparingInt(RallyFacts::rallyNumber));
        Map<Long, GameContext> games = trackGames(ordered, upperIsPlayerA, start);

        List<Candidate> scored = new ArrayList<>();
        for (RallyFacts r : ordered) {
            double length = r.endTime() - r.startTime();
            GameContext game = games.get(r.rallyId());
            if (!r.complete() || game.outsideMatch() || length < MIN_RALLY_SECONDS || length > MAX_RALLY_SECONDS) {
                continue;
            }
            scored.add(score(r, game, videoDuration));
        }

        // Greedy by score under the target length, then shown in match order.
        List<Candidate> byScore = new ArrayList<>(scored);
        byScore.sort(Comparator.comparingInt(Candidate::score).reversed().thenComparingInt(Candidate::rallyNumber));
        Set<Long> picked = new HashSet<>();
        double total = 0;
        for (Candidate c : byScore) {
            // A short clip or a quiet match may have no standout rally; still offer the best few.
            boolean belowBar = c.score() < MIN_SUGGESTED_SCORE && picked.size() >= MIN_SUGGESTED_CLIPS;
            if (picked.size() >= TARGET_CLIPS || belowBar) {
                break;
            }
            if (total + c.clipDuration() > TARGET_REEL_SECONDS) {
                continue;
            }
            picked.add(c.rallyId());
            total += c.clipDuration();
        }

        List<Candidate> result = new ArrayList<>(scored.size());
        for (Candidate c : scored) {
            result.add(picked.contains(c.rallyId()) ? withSuggested(c) : c);
        }
        return result;
    }

    /**
     * Turns the AI's running per-side count into per-player scores within each game. The AI counts by court
     * half and does not always reset between games, while players change ends after every game and at 11 in
     * game 3. So the walk ends a game by the scoring rules, restarts it at 0-0 and follows who is on which half.
     * A count that drops below the game's starting point means the stored data already restarts per game.
     * Once a player has won two games (or a third game has ended) the match is over and later rallies are
     * marked afterMatch.
     */
    public static Map<Long, GameContext> trackGames(List<RallyFacts> ordered, boolean upperIsPlayerA) {
        return trackGames(ordered, upperIsPlayerA, Start.NONE);
    }

    public static Map<Long, GameContext> trackGames(List<RallyFacts> rallies, boolean upperIsPlayerA, Start start) {
        List<RallyFacts> ordered = smoothMisreads(rallies);
        Map<Long, GameContext> out = new HashMap<>();
        int game = start.game();
        int offUpper = 0, offLower = 0;   // side counts when the game started
        int segUpper = 0, segLower = 0;   // per-game side counts when the players last changed ends
        int baseA = start.scoreA(), baseB = start.scoreB(); // player scores when the players last changed ends
        boolean aOnUpper = upperIsPlayerA;
        boolean switchedAt11 = game == 3 && Math.max(baseA, baseB) >= 11;
        int gamesA = 0, gamesB = 0;       // games won in this video; earlier games are unknown
        boolean matchOver = false;
        GameContext last = null;
        RallyFacts lastFacts = null;      // the rally last holds
        List<RallyFacts> counted = new ArrayList<>(); // rallies of the first game so far, until a game ends
        int prevTotal = -1;                           // the previous rally's raw upper + lower count
        boolean anchored = false;                     // the first drop (first scoreboard reading) was handled

        for (RallyFacts r : ordered) {
            if (matchOver) {
                // Keeps the final score of the match, so a scoreboard following the video does not jump.
                out.put(r.rallyId(), new GameContext(game, last.aAfter(), last.bAfter(), last.aAfter(), last.bAfter(),
                        false, false, last.aOnUpper(), true, false));
                continue;
            }
            // Warm-up before the match: the AI counts from 0-0 until it reads the scoreboard. When the count
            // then drops in the first game (no game ended yet, video starting at 0-0) and the scoreboard shows
            // fewer points played than rallies counted, the extra rallies at the start were not points.
            int total = r.scoreUpper() + r.scoreLower();
            boolean firstGame = gamesA + gamesB == 0 && start.equals(Start.NONE);
            // Only a handful of warm-up rallies are plausible. A larger count that drops is the AI restarting
            // its count for the next game (it missed a point, so the game never reached 21 here): not warm-up.
            boolean drop = prevTotal >= 0 && total < prevTotal;
            if (firstGame && !anchored && drop) {
                anchored = true; // only the first drop can be the first scoreboard reading
                if (prevTotal <= MAX_WARM_UP_POINTS) {
                    int extra = counted.size() - Math.max(0, total - 1);
                    for (int i = 0; i < extra; i++) {
                        out.put(counted.get(i).rallyId(), new GameContext(game, start.scoreA(), start.scoreB(),
                                start.scoreA(), start.scoreB(), false, false, aOnUpper, false, true));
                    }
                }
            }
            // The AI restarted its count for the next game although this one never reached 21 in its count
            // (it missed points): end the game here, won by the player ahead, and change ends as usual.
            // (last.game() == game: a game that already ended by the rules has moved on and is not ended twice.)
            if (drop && last != null && last.game() == game && total <= RESTARTED_COUNT_POINTS
                    && last.aAfter() + last.bAfter() >= MIN_GAME_POINTS_BEFORE_RESTART) {
                GameContext decided = lastRallyOfGame(last, lastFacts);
                if (decided != last) {
                    last = decided;
                    out.put(lastFacts.rallyId(), last);
                }
                if (last.aAfter() > last.bAfter()) gamesA++;
                else if (last.bAfter() > last.aAfter()) gamesB++;
                // The AI may also lose the scoreboard late in the last game (match 306: 19-19, then three rallies
                // ten minutes later counted from 0-0): those are after-match footage, not a new game.
                boolean fewLeft = ordered.size() - ordered.indexOf(r) <= MAX_AFTER_MATCH_RALLIES;
                boolean longPause = r.startTime() - lastFacts.endTime() >= MATCH_END_GAP_SECONDS;
                matchOver = gamesA >= 2 || gamesB >= 2 || game >= 3 || (game == 2 && fewLeft && longPause);
                if (matchOver) {
                    out.put(r.rallyId(), new GameContext(game, last.aAfter(), last.bAfter(), last.aAfter(),
                            last.bAfter(), false, false, last.aOnUpper(), true, false));
                    prevTotal = total;
                    continue;
                }
                game++;
                offUpper = offLower = segUpper = segLower = baseA = baseB = 0;
                aOnUpper = !aOnUpper;
                switchedAt11 = false;
            }
            prevTotal = total;
            if (gamesA + gamesB == 0) {
                counted.add(r);
            }
            int upper = r.scoreUpper() - offUpper;
            int lower = r.scoreLower() - offLower;
            if (upper < 0 || lower < 0) {
                offUpper = offLower = segUpper = segLower = baseA = baseB = 0;
                upper = r.scoreUpper();
                lower = r.scoreLower();
            }
            int a = baseA + (aOnUpper ? upper - segUpper : lower - segLower);
            int b = baseB + (aOnUpper ? lower - segLower : upper - segUpper);

            String winner = normalize(r.winnerSide());
            boolean aWon = ("UPPER".equals(winner) && aOnUpper) || ("LOWER".equals(winner) && !aOnUpper);
            boolean bWon = ("UPPER".equals(winner) && !aOnUpper) || ("LOWER".equals(winner) && aOnUpper);
            // The AI names a winner for a rally the video cuts off but leaves it out of the count: with no point
            // of the winner's in this game yet, the rally was not one.
            boolean notCounted = (aWon || bWon) && ("UPPER".equals(winner) ? upper - segUpper : lower - segLower) <= 0;
            if (notCounted) {
                aWon = bWon = false;
            }
            last = new GameContext(game, Math.max(0, a - (aWon ? 1 : 0)), Math.max(0, b - (bWon ? 1 : 0)),
                    Math.max(0, a), Math.max(0, b), aWon, bWon, aOnUpper, false, false, notCounted);
            lastFacts = r;
            out.put(r.rallyId(), last);

            if ((aWon && winsGame(a, b)) || (bWon && winsGame(b, a))) {
                if (aWon) gamesA++;
                else gamesB++;
                matchOver = gamesA >= 2 || gamesB >= 2 || game >= 3;
                if (matchOver) {
                    continue;
                }
                game++;
                offUpper = r.scoreUpper();
                offLower = r.scoreLower();
                segUpper = segLower = baseA = baseB = 0;
                aOnUpper = !aOnUpper;   // players change ends after every game
                switchedAt11 = false;
            } else if (game == 3 && !switchedAt11 && Math.max(a, b) >= 11) {
                baseA = a;
                baseB = b;
                segUpper = upper;
                segLower = lower;
                aOnUpper = !aOnUpper;
                switchedAt11 = true;
            }
        }
        dropPointsTheScoreDidNotShow(ordered, out);
        return out;
    }

    /**
     * A rally with a winner should add one point to that player. When two rallies in a row name the same
     * winner but the score went up only once (match 308: rally 2 "winner_net_shot" 1-2, rally 3
     * "ocr_confirmed_lower" still 1-2), only one of them was a point. The scoreboard-confirmed rally keeps it;
     * the other is kept in the list without a winner, so point counts and "điểm thua" insights are not doubled.
     * A guessed point that the next scoreboard reading contradicts is dropped as well (see takeBackGuesses).
     */
    static void dropPointsTheScoreDidNotShow(List<RallyFacts> ordered, Map<Long, GameContext> out) {
        RallyFacts prevFacts = null;
        GameContext prev = null;
        for (int i = 0; i < ordered.size(); i++) {
            RallyFacts r = ordered.get(i);
            GameContext g = out.get(r.rallyId());
            if (g == null || g.outsideMatch()) {
                prevFacts = null;
                prev = null;
                continue;
            }
            boolean won = g.aWon() || g.bWon();
            if (won && r.scoreboardConfirmed()) {
                takeBackGuesses(ordered, i, out);
                g = out.get(r.rallyId());
                prev = prevFacts == null ? null : out.get(prevFacts.rallyId());
            }
            boolean scoreUnchanged = prev != null && prev.game() == g.game()
                    && g.aAfter() == prev.aAfter() && g.bAfter() == prev.bAfter();
            if (won && scoreUnchanged) {
                boolean sameWinner = (g.aWon() && prev.aWon()) || (g.bWon() && prev.bWon());
                if (sameWinner && r.scoreboardConfirmed() && !prevFacts.scoreboardConfirmed()) {
                    // The earlier rally's point was a guess the scoreboard did not show: move it here.
                    GameContext earlier = prev.withoutPoint();
                    out.put(prevFacts.rallyId(), earlier);
                    g = g.startingFrom(earlier.aAfter(), earlier.bAfter());
                } else {
                    g = g.startingFrom(prev.aAfter(), prev.bAfter()).withoutPoint();
                }
                out.put(r.rallyId(), g);
            }
            prevFacts = r;
            prev = g;
        }
    }

    /**
     * Within a game the score never goes back. When the scoreboard confirms rally i at a score below the one
     * guessed for the rallies before it (match 345: 1-1 read, 1-2 guessed, 2-1 read), those guesses were not
     * points. They are taken back only when that makes rally i exactly the next point; otherwise the readings
     * themselves disagree and nothing is changed.
     */
    private static void takeBackGuesses(List<RallyFacts> ordered, int i, Map<Long, GameContext> out) {
        GameContext g = out.get(ordered.get(i).rallyId());
        int first = i;
        for (int k = i - 1; k >= 0; k--) {
            GameContext c = out.get(ordered.get(k).rallyId());
            if (c == null || c.outsideMatch() || c.game() != g.game()
                    || (c.aAfter() <= g.aAfter() && c.bAfter() <= g.bAfter())) {
                break;
            }
            if ((c.aWon() || c.bWon()) && ordered.get(k).scoreboardConfirmed()) {
                return;
            }
            first = k;
        }
        GameContext base = out.get(ordered.get(first).rallyId());
        int a = base.aBefore();
        int b = base.bBefore();
        if (first == i || g.aAfter() != a + (g.aWon() ? 1 : 0) || g.bAfter() != b + (g.bWon() ? 1 : 0)) {
            return;
        }
        for (int k = first; k < i; k++) {
            GameContext c = out.get(ordered.get(k).rallyId());
            out.put(ordered.get(k).rallyId(), new GameContext(c.game(), a, b, a, b, false, false, c.aOnUpper(),
                    c.afterMatch(), c.beforeMatch(), c.winnerUncertain() || c.aWon() || c.bWon()));
        }
        out.put(ordered.get(i).rallyId(), g.startingFrom(a, b));
    }

    /**
     * The last rally of a game that ended without reaching a winning score in the AI's count. Broadcasts cut
     * away after the game's last point, so its winner is often a guess from the last stroke, and a net shot
     * that touched the net reads as a winner for its hitter (match 308: 14-20, then 15-20 and a new game).
     * The game did end on this rally, so when only one player had game point before it, that player won it.
     * A winner the scoreboard confirmed is kept.
     */
    static GameContext lastRallyOfGame(GameContext g, RallyFacts r) {
        if (r == null || r.scoreboardConfirmed()) {
            return g;
        }
        boolean aGamePoint = hasGamePoint(g.aBefore(), g.bBefore());
        boolean bGamePoint = hasGamePoint(g.bBefore(), g.aBefore());
        if (aGamePoint && !bGamePoint && g.bWon()) {
            return new GameContext(g.game(), g.aBefore(), g.bBefore(), g.aBefore() + 1, g.bBefore(), true, false,
                    g.aOnUpper(), g.afterMatch(), g.beforeMatch());
        }
        if (bGamePoint && !aGamePoint && g.aWon()) {
            return new GameContext(g.game(), g.aBefore(), g.bBefore(), g.aBefore(), g.bBefore() + 1, false, true,
                    g.aOnUpper(), g.afterMatch(), g.beforeMatch());
        }
        return g;
    }

    /** Rallies ahead that can show a side's count was misread. */
    static final int MISREAD_LOOKAHEAD = 3;
    /** A count dropping by at most this much within a game is a misread; a larger drop is a new game. */
    static final int MISREAD_MAX_DROP = 2;

    /**
     * Within a game a side's count never goes down. When a reading is followed, within a few rallies, by a
     * slightly lower one (18-21 then 19-20), the higher reading was misread: it is lowered to the later value,
     * so the score neither jumps back nor ends a game early (a misread 21 ended game 2 of match 308 at 18-21
     * and made up a game 3). A large drop is the count restarting for the next game and is left alone, as
     * are the first few points of the video, where a drop is the first scoreboard reading after warm-up.
     */
    static List<RallyFacts> smoothMisreads(List<RallyFacts> ordered) {
        List<RallyFacts> out = new ArrayList<>(ordered.size());
        boolean restarted = false; // the count has restarted once: warm-up is over
        for (int i = 0; i < ordered.size(); i++) {
            RallyFacts r = ordered.get(i);
            if (i > 0 && (r.scoreUpper() < ordered.get(i - 1).scoreUpper() - MISREAD_MAX_DROP
                    || r.scoreLower() < ordered.get(i - 1).scoreLower() - MISREAD_MAX_DROP)) {
                restarted = true;
            }
            if (!restarted && r.scoreUpper() + r.scoreLower() <= MAX_WARM_UP_POINTS) {
                out.add(r);
                continue;
            }
            int upper = r.scoreUpper();
            int lower = r.scoreLower();
            for (int j = i + 1; j < ordered.size() && j <= i + MISREAD_LOOKAHEAD; j++) {
                RallyFacts next = ordered.get(j);
                RallyFacts beforeNext = ordered.get(j - 1);
                if (next.scoreUpper() < beforeNext.scoreUpper() - MISREAD_MAX_DROP
                        || next.scoreLower() < beforeNext.scoreLower() - MISREAD_MAX_DROP) {
                    break; // the count restarted: what follows belongs to another game
                }
                upper = Math.min(upper, next.scoreUpper());
                lower = Math.min(lower, next.scoreLower());
            }
            out.add(upper == r.scoreUpper() && lower == r.scoreLower() ? r
                    : new RallyFacts(r.rallyId(), r.rallyNumber(), r.startTime(), r.endTime(), r.totalStrokes(),
                            r.winnerSide(), upper, lower, r.endStroke(), r.endHitterSide(), r.complete(),
                            r.winReason()));
        }
        return out;
    }

    static Candidate score(RallyFacts r, GameContext g, Double videoDuration) {
        String winner = normalize(r.winnerSide());
        int score = Math.min(r.totalStrokes(), 30) * 2;
        List<String> reasons = new ArrayList<>();
        String label = null;

        if (g.aWon() || g.bWon()) {
            int winnerBefore = g.aWon() ? g.aBefore() : g.bBefore();
            int loserBefore = g.aWon() ? g.bBefore() : g.aBefore();
            if (winsGame(winnerBefore + 1, loserBefore)) {
                score += 40;
                reasons.add("Điểm kết thúc ván " + g.game());
                label = "Kết thúc ván " + g.game() + " · " + g.aAfter() + "-" + g.bAfter();
            } else if (hasGamePoint(loserBefore, winnerBefore)) {
                score += 30;
                reasons.add("Cứu điểm game");
                label = "Cứu điểm game ván " + g.game();
            }

            String endStroke = normalize(r.endStroke());
            if (FINISHING_STROKES.contains(endStroke) && winner.equals(normalize(r.endHitterSide()))) {
                score += 20;
                String name = "SMASH".equals(endStroke) ? "Smash ăn điểm" : "Tấn công lưới ăn điểm";
                reasons.add(name);
                if (label == null) {
                    label = name;
                }
            }
        }

        if (r.totalStrokes() >= 15) {
            reasons.add(0, "Pha cầu dài " + r.totalStrokes() + " cú");
            if (label == null || r.totalStrokes() >= 25) {
                label = label == null ? "Pha cầu " + r.totalStrokes() + " cú" : label + " · " + r.totalStrokes() + " cú";
            }
        }
        if (label == null) {
            // The rally number is shown next to the label already, so name the rally by its length.
            label = "Pha cầu " + r.totalStrokes() + " cú";
        }

        double clipStart = Math.max(0, r.startTime() - PRE_ROLL_SECONDS);
        double clipEnd = r.endTime() + POST_ROLL_SECONDS;
        // Rally times are on the full video's clock. A segment analysis reports only the segment's length as
        // its duration (e.g. 120 s for 9:30-11:30), which is shorter than the rally times: clamping to it would
        // put the clip's end before its start. Clamp only to a duration that the rally actually fits in.
        if (videoDuration != null && videoDuration > 0 && videoDuration >= r.endTime()) {
            clipEnd = Math.min(clipEnd, videoDuration);
        }

        return new Candidate(r.rallyId(), r.rallyNumber(), r.startTime(), r.endTime(), round(clipStart), round(clipEnd),
                r.totalStrokes(), winner, g.game(), g.aBefore(), g.bBefore(), score, label, List.copyOf(reasons), false);
    }

    /** 21 with a two-point lead, or 30 (the cap at 29-29). */
    public static boolean winsGame(int winnerScore, int loserScore) {
        return winnerScore == 30 || (winnerScore >= 21 && winnerScore - loserScore >= 2);
    }

    /** The side has game point: one more rally would win the game. */
    public static boolean hasGamePoint(int sideScore, int otherScore) {
        return winsGame(sideScore + 1, otherScore);
    }

    private static Candidate withSuggested(Candidate c) {
        return new Candidate(c.rallyId(), c.rallyNumber(), c.startTime(), c.endTime(), c.clipStart(), c.clipEnd(),
                c.totalStrokes(), c.winnerSide(), c.gameNumber(), c.scoreABefore(), c.scoreBBefore(), c.score(),
                c.label(), c.reasons(), true);
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim().toUpperCase(Locale.ROOT);
    }

    private static double round(double seconds) {
        return Math.round(seconds * 1000.0) / 1000.0;
    }
}
