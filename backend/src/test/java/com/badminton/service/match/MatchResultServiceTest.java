package com.badminton.service.match;

import com.badminton.dto.match.MatchResult;
import com.badminton.entity.match.Match;
import com.badminton.repository.analysis.RallyRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class MatchResultServiceTest {

    private record Score(Long matchId, Long id, Integer rallyNumber, String winnerSide, Integer scoreUpper,
                         Integer scoreLower, Boolean partialVideo,
                         String winReason) implements RallyRepository.RallyScore {
        public Long getMatchId() { return matchId; }
        public Long getId() { return id; }
        public Integer getRallyNumber() { return rallyNumber; }
        public String getWinnerSide() { return winnerSide; }
        public Integer getScoreUpper() { return scoreUpper; }
        public Integer getScoreLower() { return scoreLower; }
        public Boolean getPartialVideo() { return partialVideo; }
        public String getWinReason() { return winReason; }
        public BigDecimal getStartTime() { return BigDecimal.valueOf(rallyNumber * 30L); }
        public BigDecimal getEndTime() { return BigDecimal.valueOf(rallyNumber * 30L + 10); }
    }

    /** The same rallies from an analysis of only part of a YouTube video, ending before the video does. */
    private static List<RallyRepository.RallyScore> partOfVideo(List<RallyRepository.RallyScore> rallies) {
        return rallies.stream()
                .map(r -> (RallyRepository.RallyScore) new Score(r.getMatchId(), r.getId(), r.getRallyNumber(),
                        r.getWinnerSide(), r.getScoreUpper(), r.getScoreLower(), true, r.getWinReason()))
                .toList();
    }

    /** Points won on one half of the court, as the AI's running count per side. */
    private static void run(List<RallyRepository.RallyScore> into, String side, int points, int[] count) {
        run(into, side, points, count, "ocr_confirmed_" + side.toLowerCase());
    }

    private static void run(List<RallyRepository.RallyScore> into, String side, int points, int[] count,
                            String winReason) {
        for (int i = 0; i < points; i++) {
            if ("UPPER".equals(side)) count[0]++;
            else count[1]++;
            long n = into.size() + 1;
            into.add(new Score(1L, n, (int) n, side, count[0], count[1], false, winReason));
        }
    }

    private static Match match() {
        return Match.builder().id(1L).upperPlayer("PLAYER_A").startGame(1).startScoreA(0).startScoreB(0).build();
    }

    @Test
    void straightGamesWinnerAndScores() {
        int[] count = {0, 0};
        List<RallyRepository.RallyScore> rallies = new ArrayList<>();
        run(rallies, "LOWER", 15, count);  // game 1: B (lower) 15 points
        run(rallies, "UPPER", 21, count);  // A (upper) wins 21-15
        run(rallies, "LOWER", 21, count);  // game 2: A now on lower, wins 21-0
        run(rallies, "UPPER", 2, count);   // play picked up after the match

        MatchResult result = MatchResultService.resultOf(match(), rallies);

        assertThat(result.winner()).isEqualTo("PLAYER_A");
        assertThat(result.games()).containsExactly(
                new MatchResult.GameScore(21, 15, true),
                new MatchResult.GameScore(21, 0, true));
    }

    @Test
    void unseenMatchPointRallyCompletesTheMatch() {
        int[] count = {0, 0};
        List<RallyRepository.RallyScore> rallies = new ArrayList<>();
        run(rallies, "LOWER", 15, count);  // game 1: B (lower) 15 points
        run(rallies, "UPPER", 21, count);  // A wins 21-15
        run(rallies, "UPPER", 12, count);  // game 2: B (now upper) 12 points
        run(rallies, "LOWER", 20, count);  // A reaches match point; the last rally was not seen

        MatchResult result = MatchResultService.resultOf(match(), rallies);

        assertThat(result.winner()).isEqualTo("PLAYER_A");
        assertThat(result.games()).containsExactly(
                new MatchResult.GameScore(21, 15, true),
                new MatchResult.GameScore(21, 12, true));
    }

    @Test
    void partOfVideoEndingOnMatchPointLeavesTheMatchOpen() {
        int[] count = {0, 0};
        List<RallyRepository.RallyScore> rallies = new ArrayList<>();
        run(rallies, "LOWER", 15, count);  // game 1: B (lower) 15 points
        run(rallies, "UPPER", 21, count);  // A wins 21-15
        run(rallies, "UPPER", 12, count);  // game 2: B (now upper) 12 points
        run(rallies, "LOWER", 20, count);  // A has match point when the chosen part of the video ends

        MatchResult result = MatchResultService.resultOf(match(), partOfVideo(rallies));

        assertThat(result.winner()).isNull();
        assertThat(result.games()).containsExactly(
                new MatchResult.GameScore(21, 15, true),
                new MatchResult.GameScore(20, 12, false));
    }

    @Test
    void gameEndingOnAGuessedRallyGoesToThePlayerWithGamePoint() {
        // Match 308: at 14-20 the AI gave the last rally of game 1 to the wrong player (15-20), then game 2
        // started. B had game point, so B won that rally: 21-14, not 21-15.
        int[] count = {0, 0};
        List<RallyRepository.RallyScore> rallies = new ArrayList<>();
        run(rallies, "LOWER", 20, count);  // game 1: B (lower) 20 points
        run(rallies, "UPPER", 14, count);  // A (upper) 14
        run(rallies, "UPPER", 1, count, "winner_net_shot"); // 15, guessed wrong
        run(rallies, "UPPER", 1, new int[]{0, 0}); // the count restarts for game 2

        MatchResult result = MatchResultService.resultOf(match(), rallies);

        assertThat(result.games().get(0)).isEqualTo(new MatchResult.GameScore(14, 21, true));
    }

    @Test
    void aGameCountedOnWithoutTheScoreboardIsEstimated() {
        // Match 306, game 2: read up to 19-17, then two guessed rallies made it 19-19 (really 20-17).
        int[] count = {0, 0};
        List<RallyRepository.RallyScore> rallies = new ArrayList<>();
        run(rallies, "LOWER", 17, count);
        run(rallies, "UPPER", 20, count);
        run(rallies, "UPPER", 1, count, "winner_net_attack"); // game 1 to A; one guessed last point is normal
        run(rallies, "UPPER", 17, count);  // game 2: B (now upper) 17
        run(rallies, "LOWER", 19, count);  // A 19
        run(rallies, "UPPER", 2, count, "next_rally_server");

        MatchResult result = MatchResultService.resultOf(match(), rallies);

        assertThat(result.games()).containsExactly(
                new MatchResult.GameScore(21, 17, true, false),
                new MatchResult.GameScore(19, 19, false, true));
    }

    @Test
    void videoStoppingMidGameHasNoWinner() {
        int[] count = {0, 0};
        List<RallyRepository.RallyScore> rallies = new ArrayList<>();
        run(rallies, "UPPER", 21, count);  // game 1 to A
        run(rallies, "UPPER", 5, count);   // game 2: B (now upper) leads 5-0 when the video ends

        MatchResult result = MatchResultService.resultOf(match(), rallies);

        assertThat(result.winner()).isNull();
        assertThat(result.games()).containsExactly(
                new MatchResult.GameScore(21, 0, true),
                new MatchResult.GameScore(0, 5, false));
    }
}
