package com.badminton.service.highlight;

import com.badminton.service.highlight.HighlightSelector.Candidate;
import com.badminton.service.highlight.HighlightSelector.RallyFacts;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class HighlightSelectorTest {

    private static RallyFacts rally(long id, double start, int strokes, String winner, int up, int low,
                                    String endStroke, String endHitter) {
        return new RallyFacts(id, (int) id, start, start + strokes * 1.2, strokes, winner, up, low,
                endStroke, endHitter, true);
    }

    private static Candidate only(RallyFacts r) {
        return HighlightSelector.rank(List.of(r), null, true).get(0);
    }

    /** Rallies that take the score from 0-0 to the given side counts, each won on the given half. */
    private static List<RallyFacts> run(List<RallyFacts> into, String winner, int points, int[] count) {
        for (int i = 0; i < points; i++) {
            if ("UPPER".equals(winner)) count[0]++;
            else count[1]++;
            long id = into.size() + 1;
            into.add(rally(id, id * 40.0, 6, winner, count[0], count[1], "CLEAR", winner));
        }
        return into;
    }

    @Test
    void gameWinningRallyIsLabelledAndShowsScoreItWasPlayedAt() {
        Candidate c = only(rally(1, 10, 6, "LOWER", 18, 21, "CLEAR", "UPPER"));

        assertThat(c.reasons()).contains("Điểm kết thúc ván 1");
        assertThat(c.label()).isEqualTo("Kết thúc ván 1 · 18-21");
        assertThat(c.scoreABefore()).isEqualTo(18);
        assertThat(c.scoreBBefore()).isEqualTo(20);
    }

    @Test
    void savingAGamePointCounts() {
        // A (upper) led 20-18 and lost the rally.
        Candidate c = only(rally(1, 10, 4, "LOWER", 20, 19, "DROP", "LOWER"));

        assertThat(c.reasons()).containsExactly("Cứu điểm game");
    }

    @Test
    void smashOnlyCountsWhenTheHitterWonThePoint() {
        List<Candidate> ranked = HighlightSelector.rank(List.of(
                rally(1, 10, 5, "UPPER", 1, 0, "SMASH", "UPPER"),
                rally(2, 30, 5, "LOWER", 1, 1, "SMASH", "UPPER")), null, true);

        assertThat(ranked.get(0).label()).isEqualTo("Smash ăn điểm");
        assertThat(ranked.get(1).reasons()).isEmpty();
        assertThat(ranked.get(0).score()).isGreaterThan(ranked.get(1).score());
    }

    @Test
    void deuceIsNotAGameWin() {
        assertThat(HighlightSelector.winsGame(21, 20)).isFalse();
        assertThat(HighlightSelector.winsGame(22, 20)).isTrue();
        assertThat(HighlightSelector.winsGame(30, 29)).isTrue();
        assertThat(HighlightSelector.hasGamePoint(29, 29)).isTrue();
    }

    @Test
    void runningCountIsSplitIntoGamesAndFollowsPlayersAcrossEnds() {
        // The AI never resets: game 1 ends 21-15 for A (upper), then B takes the first 5 points of game 2
        // from the upper half, since the players changed ends. Stored counts keep climbing: 26-15.
        int[] count = {0, 0};
        List<RallyFacts> rallies = new ArrayList<>();
        run(rallies, "LOWER", 15, count);
        run(rallies, "UPPER", 21, count);
        run(rallies, "UPPER", 5, count);
        RallyFacts last = rallies.get(rallies.size() - 1);
        assertThat(last.scoreUpper()).isEqualTo(26);

        List<Candidate> ranked = HighlightSelector.rank(rallies, null, true);
        Candidate gameEnd = ranked.get(35);
        Candidate lastOfGame2 = ranked.get(ranked.size() - 1);

        assertThat(gameEnd.label()).startsWith("Kết thúc ván 1 · 21-15");
        assertThat(lastOfGame2.gameNumber()).isEqualTo(2);
        // Before the 5th point of game 2: A 0, B 4.
        assertThat(lastOfGame2.scoreABefore()).isZero();
        assertThat(lastOfGame2.scoreBBefore()).isEqualTo(4);
    }

    @Test
    void decidingGameSwapsEndsAtEleven() {
        int[] count = {0, 0};
        List<RallyFacts> rallies = new ArrayList<>();
        run(rallies, "UPPER", 21, count);   // game 1: A on upper wins 21-0
        run(rallies, "UPPER", 21, count);   // game 2: B on upper wins 21-0
        run(rallies, "UPPER", 11, count);   // game 3: A back on upper, reaches 11 and changes ends
        run(rallies, "UPPER", 2, count);    // now B is on upper

        List<Candidate> ranked = HighlightSelector.rank(rallies, null, true);
        Candidate last = ranked.get(ranked.size() - 1);

        assertThat(last.gameNumber()).isEqualTo(3);
        assertThat(last.scoreABefore()).isEqualTo(11);
        assertThat(last.scoreBBefore()).isEqualTo(1);
    }

    @Test
    void ralliesAfterAStraightGamesWinAreMarkedAfterTheMatch() {
        int[] count = {0, 0};
        List<RallyFacts> rallies = new ArrayList<>();
        run(rallies, "UPPER", 21, count);   // game 1: A on upper wins 21-0
        run(rallies, "LOWER", 21, count);   // game 2: A, now on lower, wins 21-0: match over
        run(rallies, "UPPER", 3, count);    // play the AI picked up after the match

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);
        HighlightSelector.GameContext lastPoint = games.get(42L);
        HighlightSelector.GameContext after = games.get(45L);

        assertThat(lastPoint.afterMatch()).isFalse();
        assertThat(lastPoint.game()).isEqualTo(2);
        assertThat(after.afterMatch()).isTrue();
        assertThat(after.game()).isEqualTo(2);
        // The final score is kept, not a new game.
        assertThat(after.aAfter()).isEqualTo(21);
        assertThat(after.bAfter()).isZero();
        assertThat(HighlightSelector.rank(rallies, null, true)).noneMatch(c -> c.rallyNumber() > 42);
    }

    @Test
    void videoStartingMidGameUsesTheGivenScore() {
        // The video starts in game 2 at A 15 - B 18 (A on upper); the AI counts from 0-0.
        int[] count = {0, 0};
        List<RallyFacts> rallies = new ArrayList<>();
        run(rallies, "LOWER", 3, count);    // B reaches 21-15: game 2 ends
        run(rallies, "UPPER", 1, count);    // game 3: players changed ends, B is on upper

        List<Candidate> ranked = HighlightSelector.rank(rallies, null, true, new HighlightSelector.Start(2, 15, 18));

        assertThat(ranked.get(2).label()).startsWith("Kết thúc ván 2 · 15-21");
        assertThat(ranked.get(3).gameNumber()).isEqualTo(3);
        assertThat(ranked.get(3).scoreABefore()).isZero();
        assertThat(ranked.get(3).scoreBBefore()).isZero();
    }

    @Test
    void storedScoresThatAlreadyRestartPerGameAreKept() {
        List<Candidate> ranked = HighlightSelector.rank(List.of(
                rally(1, 10, 6, "UPPER", 21, 10, "CLEAR", "UPPER"),
                rally(2, 50, 6, "LOWER", 0, 1, "CLEAR", "LOWER")), null, true);

        assertThat(ranked.get(1).gameNumber()).isEqualTo(2);
        // Game 2: A moved to the lower half and won the first point.
        assertThat(ranked.get(1).scoreABefore()).isZero();
        assertThat(ranked.get(1).scoreBBefore()).isZero();
    }

    @Test
    void clipsArePaddedAndClampedToTheVideo() {
        Candidate c = HighlightSelector.rank(List.of(new RallyFacts(1, 1, 0.5, 60.5, 10, "UPPER", 1, 0, null, null, true)),
                61.0, true).get(0);

        assertThat(c.clipStart()).isZero();
        assertThat(c.clipEnd()).isEqualTo(61.0);
    }

    @Test
    void aGuessedPointTheScoreboardDidNotShowMovesToTheConfirmedRally() {
        // Match 308, rallies 1-3: upper won 1-0 (read), lower "won" rally 2 by a guess (1-1), then the
        // scoreboard read 1-1 after rally 3 as well: only one of rallies 2 and 3 was a point.
        List<RallyFacts> rallies = List.of(
                new RallyFacts(1, 1, 10, 14, 4, "UPPER", 1, 0, null, null, true, "ocr_confirmed_upper"),
                new RallyFacts(2, 2, 30, 40, 8, "LOWER", 1, 1, null, null, true, "winner_net_shot"),
                new RallyFacts(3, 3, 45, 50, 5, "LOWER", 1, 1, null, null, true, "ocr_confirmed_lower"));

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.get(2L).winnerUncertain()).isTrue();
        assertThat(games.get(2L).aWon() || games.get(2L).bWon()).isFalse();
        assertThat(games.get(2L).bAfter()).isZero();
        assertThat(games.get(3L).bWon()).isTrue();
        assertThat(games.get(3L).bBefore()).isZero();
        assertThat(games.get(3L).bAfter()).isEqualTo(1);
    }

    @Test
    void aWinnerWithoutAnyPointInTheCountIsUncertain() {
        // Match 359, an 8 s clip: the only rally is cut off, has a guessed winner and the count stays 0-0.
        List<RallyFacts> rallies = List.of(
                new RallyFacts(1, 1, 1, 5, 5, "UPPER", 0, 0, null, null, false, "winner_net_shot"));

        HighlightSelector.GameContext g = HighlightSelector.trackGames(rallies, true).get(1L);
        assertThat(g.winnerUncertain()).isTrue();
        assertThat(g.aWon()).isFalse();
        assertThat(g.aAfter()).isZero();

        // The same from a given starting score: it stays as given.
        g = HighlightSelector.trackGames(rallies, true, new HighlightSelector.Start(2, 5, 3)).get(1L);
        assertThat(g.winnerUncertain()).isTrue();
        assertThat(g.aBefore()).isEqualTo(5);
        assertThat(g.aAfter()).isEqualTo(5);
        assertThat(g.bAfter()).isEqualTo(3);
    }

    @Test
    void aSecondWinnerWithoutAScoreChangeIsNotCounted() {
        List<RallyFacts> rallies = List.of(
                new RallyFacts(1, 1, 10, 14, 4, "LOWER", 0, 1, null, null, true, "ocr_confirmed_lower"),
                new RallyFacts(2, 2, 30, 40, 8, "LOWER", 0, 1, null, null, true, "winner_net_shot"));

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.get(1L).bWon()).isTrue();
        assertThat(games.get(2L).winnerUncertain()).isTrue();
        assertThat(games.get(2L).bBefore()).isEqualTo(1);
        assertThat(games.get(2L).bAfter()).isEqualTo(1);
    }

    @Test
    void aGuessedPointTheNextReadingContradictsIsTakenBack() {
        // Match 345: 1-1 read, then a guess for lower (1-2), then the scoreboard reads 2-1: the score went back.
        List<RallyFacts> rallies = List.of(
                new RallyFacts(1, 1, 10, 14, 4, "UPPER", 1, 0, null, null, true, "ocr_confirmed_upper"),
                new RallyFacts(2, 2, 30, 40, 8, "LOWER", 1, 1, null, null, true, "ocr_confirmed_lower"),
                new RallyFacts(3, 3, 45, 50, 5, "LOWER", 1, 2, null, null, true, "next_rally_server"),
                new RallyFacts(4, 4, 52, 58, 5, "LOWER", 1, 3, null, null, true, "winner_net_shot"),
                new RallyFacts(5, 5, 60, 70, 9, "UPPER", 2, 1, null, null, true, "ocr_confirmed_upper"));

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        for (long guessed = 3; guessed <= 4; guessed++) {
            assertThat(games.get(guessed).winnerUncertain()).isTrue();
            assertThat(games.get(guessed).bWon()).isFalse();
            assertThat(games.get(guessed).aAfter()).isEqualTo(1);
            assertThat(games.get(guessed).bAfter()).isEqualTo(1);
        }
        assertThat(games.get(5L).aWon()).isTrue();
        assertThat(games.get(5L).aBefore()).isEqualTo(1);
        assertThat(games.get(5L).aAfter()).isEqualTo(2);
        assertThat(games.get(5L).bAfter()).isEqualTo(1);
    }

    @Test
    void aRestartedCountDoesNotLowerTheRalliesBeforeIt() {
        // Match 306, game 2: 3-7 is followed by 3-8, 4-8 and a restart at 8-5; it was shown as 3-5.
        List<RallyFacts> rallies = new ArrayList<>();
        int[] count = {0, 0};
        run(rallies, "UPPER", 3, count);
        run(rallies, "LOWER", 8, count);
        run(rallies, "UPPER", 1, count);
        rallies.add(rally(13, 600, 4, "LOWER", 8, 5, null, null));

        List<RallyFacts> smoothed = HighlightSelector.smoothMisreads(rallies);

        assertThat(smoothed.get(9).scoreLower()).isEqualTo(7);
        assertThat(smoothed.get(10).scoreLower()).isEqualTo(8);
    }

    @Test
    void aSegmentLengthShorterThanTheRallyTimesDoesNotCutTheClip() {
        // Segment 9:30-11:30: the analysis reports 120 s, but the rally is at 582-585 s on the video clock.
        Candidate c = HighlightSelector.rank(List.of(new RallyFacts(1, 1, 582.37, 584.53, 4, "UPPER", 1, 0, null, null, true)),
                120.0, true).get(0);

        assertThat(c.clipEnd()).isGreaterThan(c.clipStart());
        assertThat(c.clipDuration()).isPositive();
    }

    @Test
    void defaultCutStaysUnderTargetAndIsInMatchOrder() {
        List<RallyFacts> rallies = new ArrayList<>();
        for (int i = 1; i <= 40; i++) {
            rallies.add(rally(i, i * 60.0, 10 + (i % 20), "UPPER", i % 15, 0, "CLEAR", "UPPER"));
        }

        List<Candidate> ranked = HighlightSelector.rank(rallies, null, true);
        List<Candidate> suggested = ranked.stream().filter(Candidate::suggested).toList();

        assertThat(suggested).isNotEmpty().hasSizeLessThanOrEqualTo(HighlightSelector.TARGET_CLIPS);
        assertThat(suggested.stream().mapToDouble(Candidate::clipDuration).sum())
                .isLessThanOrEqualTo(HighlightSelector.TARGET_REEL_SECONDS);
        assertThat(ranked).isSortedAccordingTo((a, b) -> Integer.compare(a.rallyNumber(), b.rallyNumber()));
        Candidate best = ranked.stream().max((a, b) -> Integer.compare(a.score(), b.score())).orElseThrow();
        assertThat(best.suggested()).isTrue();
    }

    @Test
    void quietMatchStillGetsAStartingSelection() {
        List<Candidate> ranked = HighlightSelector.rank(List.of(
                rally(1, 10, 3, "UPPER", 1, 0, "CLEAR", "UPPER"),
                rally(2, 30, 4, "LOWER", 1, 1, "DROP", "LOWER"),
                rally(3, 50, 2, "UPPER", 2, 1, "LIFT", "UPPER"),
                rally(4, 70, 3, "UPPER", 3, 1, "LIFT", "UPPER")), null, true);

        assertThat(ranked).filteredOn(Candidate::suggested).hasSize(HighlightSelector.MIN_SUGGESTED_CLIPS);
    }

    @Test
    void brokenRalliesAreLeftOut() {
        List<Candidate> ranked = HighlightSelector.rank(List.of(
                new RallyFacts(1, 1, 10, 11, 1, "UPPER", 1, 0, null, null, true),
                new RallyFacts(2, 2, 20, 200, 80, "UPPER", 2, 0, null, null, true),
                new RallyFacts(3, 3, 300, 310, 8, "UPPER", 3, 0, null, null, false)), null, true);

        assertThat(ranked).isEmpty();
    }

    @Test
    void warmUpRalliesBeforeTheFirstScoreboardReadingAreMarkedBeforeTheMatch() {
        // Match 330: the AI counted two warm-up rallies (1-0, 1-1), then read the scoreboard at 1-0.
        List<RallyFacts> rallies = List.of(
                rally(1, 270, 4, "UPPER", 1, 0, null, null),
                rally(2, 289, 1, "LOWER", 1, 1, null, null),
                rally(3, 380, 14, "UPPER", 1, 0, null, null),
                rally(4, 406, 4, "LOWER", 1, 1, null, null),
                rally(5, 426, 11, "LOWER", 1, 2, null, null));

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.get(1L).beforeMatch()).isTrue();
        assertThat(games.get(2L).beforeMatch()).isTrue();
        assertThat(games.get(1L).aWon() || games.get(1L).bWon()).isFalse();
        assertThat(games.get(3L).beforeMatch()).isFalse();
        assertThat(games.get(3L).aAfter()).isEqualTo(1);
        assertThat(games.get(3L).bAfter()).isEqualTo(0);
        assertThat(games.get(5L).aAfter()).isEqualTo(1);
        assertThat(games.get(5L).bAfter()).isEqualTo(2);
    }

    @Test
    void aCountRestartingForTheNextGameIsNotWarmUp() {
        // Match 308: the AI missed points, so game 1 ended at 20-15 in its count, then restarted at 1-0.
        List<RallyFacts> rallies = new ArrayList<>();
        int[] count = {0, 0};
        run(rallies, "LOWER", 20, count);
        run(rallies, "UPPER", 15, count);
        rallies.add(rally(36, 2000, 4, "UPPER", 1, 0, null, null));
        rallies.add(rally(37, 2030, 4, "LOWER", 1, 1, null, null));

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.values()).noneMatch(HighlightSelector.GameContext::beforeMatch);
        // The restart ends game 1 (won by the player ahead) and starts game 2 with the players' ends changed.
        assertThat(games.get(35L).game()).isEqualTo(1);
        assertThat(games.get(36L).game()).isEqualTo(2);
        assertThat(games.get(36L).aOnUpper()).isFalse();
        assertThat(games.get(36L).bAfter()).isEqualTo(1); // B is on the upper half now and won it
    }

    /** Game 1 at 14-20 (A upper - B lower), then a last rally the AI gave to A, then game 2 starts. */
    private static List<RallyFacts> gameEndingOnGuessedRally(String lastReason) {
        List<RallyFacts> rallies = new ArrayList<>();
        int[] count = {0, 0};
        run(rallies, "LOWER", 20, count);
        run(rallies, "UPPER", 14, count);
        rallies.add(new RallyFacts(35, 35, 1400, 1407, 6, "UPPER", 15, 20, "NET_ATTACK", "UPPER", true,
                lastReason));
        rallies.add(rally(36, 2000, 4, "UPPER", 1, 0, null, null));
        return rallies;
    }

    @Test
    void theLastRallyOfAGameGoesToThePlayerWithGamePoint() {
        // Match 308: at 14-20 the AI read a net shot that touched the net as a winner and gave the rally to
        // its hitter (15-20), yet the next rally starts game 2: B won it, 21-14.
        Map<Long, HighlightSelector.GameContext> games =
                HighlightSelector.trackGames(gameEndingOnGuessedRally("winner_net_attack"), true);

        HighlightSelector.GameContext last = games.get(35L);
        assertThat(last.bWon()).isTrue();
        assertThat(last.aWon()).isFalse();
        assertThat(last.aBefore()).isEqualTo(14);
        assertThat(last.bBefore()).isEqualTo(20);
        assertThat(last.aAfter()).isEqualTo(14);
        assertThat(last.bAfter()).isEqualTo(21);
        assertThat(games.get(36L).game()).isEqualTo(2);
    }

    @Test
    void aScoreboardConfirmedLastRallyIsKept() {
        Map<Long, HighlightSelector.GameContext> games =
                HighlightSelector.trackGames(gameEndingOnGuessedRally("ocr_confirmed_upper"), true);

        HighlightSelector.GameContext last = games.get(35L);
        assertThat(last.aWon()).isTrue();
        assertThat(last.aAfter()).isEqualTo(15);
        assertThat(last.bAfter()).isEqualTo(20);
    }

    @Test
    void aGameEndingWithoutGamePointKeepsTheLastRally() {
        // 15-9 and the count restarts: no rally decides who won, so the guessed winner stays.
        List<RallyFacts> rallies = new ArrayList<>();
        int[] count = {0, 0};
        run(rallies, "LOWER", 9, count);
        run(rallies, "UPPER", 14, count);
        rallies.add(rally(24, 1500, 6, "UPPER", 15, 9, null, null)); // 24 rallies, but the count ends at 15-9
        rallies.add(rally(25, 2000, 4, "UPPER", 0, 1, null, null));

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.get(24L).aWon()).isTrue();
        assertThat(games.get(24L).aAfter()).isEqualTo(15);
    }

    @Test
    void aGameEndedByTheRulesIsNotEndedAgainWhenTheCountRestarts() {
        List<RallyFacts> rallies = new ArrayList<>();
        int[] count = {0, 0};
        run(rallies, "UPPER", 21, count);                          // game 1: A wins 21-0
        rallies.add(rally(22, 2000, 4, "UPPER", 1, 0, null, null)); // the AI restarts its count for game 2

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.get(22L).game()).isEqualTo(2);
        assertThat(games.get(22L).afterMatch()).isFalse();
    }

    @Test
    void aCountThatDropsAfterTheVideoStartsMidGameMarksNothing() {
        // The owner gave a starting score: the count is not from 0-0, so no rally is taken as warm-up.
        List<RallyFacts> rallies = List.of(
                rally(1, 10, 4, "UPPER", 1, 0, null, null),
                rally(2, 30, 4, "LOWER", 1, 1, null, null),
                rally(3, 50, 4, "UPPER", 1, 0, null, null));

        Map<Long, HighlightSelector.GameContext> games =
                HighlightSelector.trackGames(rallies, true, new HighlightSelector.Start(1, 5, 4));

        assertThat(games.values()).noneMatch(HighlightSelector.GameContext::beforeMatch);
    }

    /** Match 308 as stored: the AI's count per court side, with a few misread rallies. */
    private static final int[][] MATCH_308 = {{1, 0, 1, 1}, {2, 1, 1, 2}, {3, 1, 1, 2}, {4, 0, 2, 2}, {5, 1, 2, 3}, {6, 1, 2, 3}, {7, 1, 2, 4}, {8, 0, 3, 4}, {9, 1, 3, 5}, {10, 0, 4, 5}, {11, 0, 5, 5}, {12, 2, 5, 5}, {13, 1, 5, 6}, {14, 1, 5, 7}, {15, 0, 6, 7}, {16, 0, 6, 7}, {17, 1, 6, 8}, {18, 1, 6, 9}, {19, 0, 7, 8}, {20, 1, 8, 9}, {21, 1, 8, 11}, {22, 1, 8, 12}, {23, 0, 9, 12}, {24, 0, 10, 12}, {25, 1, 10, 13}, {26, 0, 11, 13}, {27, 0, 12, 13}, {28, 1, 12, 14}, {29, 1, 12, 15}, {30, 1, 12, 16}, {31, 1, 12, 17}, {32, 1, 12, 18}, {33, 0, 13, 19}, {34, 1, 13, 20}, {35, 0, 14, 20}, {36, 0, 15, 20}, {37, 0, 1, 0}, {38, 0, 1, 0}, {39, 1, 1, 1}, {40, 0, 2, 1}, {41, 1, 1, 2}, {42, 0, 2, 2}, {43, 1, 2, 3}, {44, 1, 2, 4}, {45, 0, 3, 4}, {46, 0, 4, 5}, {47, 2, 4, 5}, {48, 1, 4, 6}, {49, 0, 5, 6}, {50, 0, 6, 6}, {51, 0, 7, 6}, {52, 1, 8, 7}, {53, 1, 8, 8}, {54, 1, 8, 9}, {55, 1, 8, 10}, {56, 1, 8, 11}, {57, 1, 8, 12}, {58, 0, 9, 11}, {59, 1, 9, 12}, {60, 0, 10, 12}, {61, 1, 10, 13}, {62, 0, 11, 13}, {63, 1, 11, 14}, {64, 0, 12, 14}, {65, 0, 13, 14}, {66, 1, 12, 15}, {67, 1, 12, 16}, {68, 0, 13, 16}, {69, 1, 13, 17}, {70, 1, 13, 17}, {71, 0, 14, 17}, {72, 0, 15, 17}, {73, 1, 15, 18}, {74, 1, 15, 19}, {75, 1, 15, 20}, {76, 0, 16, 19}, {77, 0, 17, 19}, {78, 1, 17, 20}, {79, 0, 18, 20}, {80, 1, 18, 21}, {81, 0, 19, 20}, {82, 1, 19, 21}, {83, 0, 20, 20}, {84, 0, 21, 20}, {85, 1, 21, 21}, {86, 1, 21, 22}, {87, 0, 22, 22}, {88, 0, 23, 22}, {89, 0, 24, 22}, {90, 2, 24, 22}, {91, 0, 22, 22}, {92, 2, 22, 22}, {93, 1, 22, 23}, {94, 0, 23, 22}, {95, 0, 24, 22}, {96, 2, 0, 0}};

    @Test
    void misreadCountsDoNotMakeScoresGoBackOrInventAGame() {
        String[] sides = {"UPPER", "LOWER", "UNKNOWN"};
        List<RallyFacts> rallies = new ArrayList<>();
        for (int[] r : MATCH_308) {
            rallies.add(rally(r[0], r[0] * 30.0, 4, sides[r[1]], r[2], r[3], null, null));
        }

        // Han Yue (player B) starts on the upper half.
        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, false);

        HighlightSelector.GameContext previous = null;
        for (RallyFacts r : rallies) {
            HighlightSelector.GameContext g = games.get(r.rallyId());
            if (g.outsideMatch()) continue;
            assertThat(g.game()).as("rally %d", r.rallyNumber()).isLessThanOrEqualTo(2);
            if (previous != null && previous.game() == g.game()) {
                assertThat(g.aAfter()).as("rally %d", r.rallyNumber()).isGreaterThanOrEqualTo(previous.aAfter());
                assertThat(g.bAfter()).as("rally %d", r.rallyNumber()).isGreaterThanOrEqualTo(previous.bAfter());
            }
            previous = g;
        }
        // Game 2 went to deuce and ended 24-22, not at a misread 18-21 followed by a made-up game 3.
        HighlightSelector.GameContext end = games.get(95L);
        assertThat(end.game()).isEqualTo(2);
        assertThat(Math.max(end.aAfter(), end.bAfter())).isEqualTo(24);
        assertThat(Math.min(end.aAfter(), end.bAfter())).isEqualTo(22);
        assertThat(games.get(96L).afterMatch()).isTrue();
    }

    /** Match 306: game 1 to A, game 2 read up to 19-19, then rallies counted from 0-0 after a pause. */
    private static List<RallyFacts> threeRalliesAfterAPauseOf(double pauseSeconds) {
        List<RallyFacts> rallies = new ArrayList<>();
        int[] count = {0, 0};
        run(rallies, "LOWER", 17, count);
        run(rallies, "UPPER", 21, count);
        // The players change ends and the scoreboard restarts.
        count[0] = 0;
        count[1] = 0;
        run(rallies, "LOWER", 19, count);
        run(rallies, "UPPER", 19, count);
        double resume = rallies.get(rallies.size() - 1).endTime() + pauseSeconds;
        for (int i = 1; i <= 3; i++) {
            long id = rallies.size() + 1;
            rallies.add(rally(id, resume + i * 25, 5, "UPPER", i, 0, "CLEAR", "UPPER"));
        }
        return rallies;
    }

    @Test
    void aFewRalliesLongAfterTheLastGameAreAfterTheMatch() {
        List<RallyFacts> rallies = threeRalliesAfterAPauseOf(570);

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.get(76L).game()).isEqualTo(2);
        assertThat(games.get(76L).afterMatch()).isFalse();
        for (long id = 77; id <= 79; id++) {
            assertThat(games.get(id).afterMatch()).isTrue();
            assertThat(games.get(id).aAfter()).isEqualTo(19);
        }
    }

    @Test
    void aGameStartingAfterANormalPauseIsKept() {
        List<RallyFacts> rallies = threeRalliesAfterAPauseOf(120);

        Map<Long, HighlightSelector.GameContext> games = HighlightSelector.trackGames(rallies, true);

        assertThat(games.get(77L).afterMatch()).isFalse();
        assertThat(games.get(77L).game()).isEqualTo(3);
    }
}
