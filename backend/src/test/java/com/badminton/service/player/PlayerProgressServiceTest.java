package com.badminton.service.player;

import com.badminton.dto.player.PlayerProgressResponse;
import com.badminton.dto.player.PlayerProgressResponse.Metric;
import com.badminton.dto.player.PlayerProgressResponse.Share;
import com.badminton.repository.player.PlayerStatsRepository.MatchRow;
import com.badminton.repository.player.PlayerStatsRepository.RallyResult;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class PlayerProgressServiceTest {

    private final List<RallyResult> results = new ArrayList<>();

    private static MatchRow match(long id, int month, String opponent) {
        return new MatchRow(id, "Trận " + id, LocalDate.of(2026, month, 1), "PUBLISHED", false, id * 10, "LOWER",
                "Yamaguchi", opponent, 100, 10, 10, null, null, null);
    }

    private void rallies(long matchId, int n, int strokes, boolean won, boolean byPlayer, String stroke) {
        for (int i = 0; i < n; i++) {
            results.add(new RallyResult(matchId, strokes, won, byPlayer, stroke));
        }
    }

    private static Metric metric(PlayerProgressResponse res, String key, String stroke) {
        return res.metrics().stream()
                .filter(m -> m.key().equals(key) && java.util.Objects.equals(m.stroke(), stroke))
                .findFirst().orElseThrow();
    }

    @Test
    void theLatestMatchIsComparedWithTheEarlierOnesByDate() {
        rallies(1, 10, 6, true, true, "NET_SHOT");
        rallies(1, 30, 6, false, true, "NET_SHOT");
        rallies(2, 30, 12, true, true, "NET_SHOT");
        rallies(2, 10, 12, false, true, "NET_SHOT");

        // Rows come newest first from the repository.
        PlayerProgressResponse res = PlayerProgressService.build(
                List.of(match(2, 5, "An"), match(1, 1, "An")), results, null);

        assertThat(res.matches()).extracting(PlayerProgressResponse.MatchRef::matchId).containsExactly(1L, 2L);
        Metric win = metric(res, "WIN_RATE", null);
        assertThat(win.baseline().rate()).isEqualTo(25);
        assertThat(win.latest().rate()).isEqualTo(75);
        assertThat(win.trend()).isEqualTo("IMPROVING");
        // Fewer own errors is better.
        Metric errors = metric(res, "OWN_ERRORS", null);
        assertThat(errors.latest().rate()).isEqualTo(25);
        assertThat(errors.trend()).isEqualTo("IMPROVING");
        assertThat(metric(res, "STROKE", "NET_SHOT").trend()).isEqualTo("IMPROVING");
        assertThat(metric(res, "LONG_RALLIES", null).trend()).isEqualTo("NOT_ENOUGH_DATA");
    }

    @Test
    void onlyMatchesAgainstTheChosenOpponentCountAndShortClipsAreSkipped() {
        rallies(1, 20, 6, true, false, null);
        rallies(2, 20, 6, false, false, null);
        rallies(3, 20, 6, true, false, null);
        rallies(4, 3, 6, true, false, null);

        PlayerProgressResponse res = PlayerProgressService.build(
                List.of(match(4, 8, "An"), match(3, 5, "An"), match(2, 3, "Sindhu"), match(1, 1, "An")), results, " an ");

        assertThat(res.matches()).extracting(PlayerProgressResponse.MatchRef::matchId).containsExactly(1L, 3L);
        assertThat(res.skippedMatches()).isEqualTo(1);
        assertThat(res.rivals()).containsExactly(new PlayerProgressResponse.Rival("An", 2));
        assertThat(metric(res, "WIN_RATE", null).trend()).isEqualTo("STABLE");
    }

    @Test
    void oneMatchHasNothingToCompare() {
        rallies(1, 20, 6, true, false, null);
        PlayerProgressResponse res = PlayerProgressService.build(List.of(match(1, 1, "An")), results, null);
        assertThat(res.matches()).hasSize(1);
        assertThat(res.metrics()).allMatch(m -> m.trend().equals("NOT_ENOUGH_DATA"));
    }

    @Test
    void aChangeWithinChanceIsNotCalledProgress() {
        // 5/10 to 6/10 is 10 points, but only one rally.
        assertThat(PlayerProgressService.trend(new Share(5, 10, 50), new Share(6, 10, 60), true)).isEqualTo("STABLE");
        assertThat(PlayerProgressService.trend(new Share(50, 100, 50), new Share(40, 100, 40), true)).isEqualTo("WORSENING");
    }

    @Test
    void aHandfulOfRalliesIsNotEnoughToCallAChange() {
        // 4/5 to 1/5 looks like a collapse, but five rallies say nothing.
        assertThat(PlayerProgressService.trend(new Share(16, 20, 80), new Share(1, 5, 20), true)).isEqualTo("NOT_ENOUGH_DATA");
    }
}
