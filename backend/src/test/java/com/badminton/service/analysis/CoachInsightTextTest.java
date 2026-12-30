package com.badminton.service.analysis;

import com.badminton.dto.match.MatchResult;
import com.badminton.entity.analysis.AiEvent;
import com.badminton.entity.match.Match;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CoachInsightTextTest {

    private static final List<AiEvent> EVENTS = List.of(
            AiEvent.builder().playerSide("UPPER").hitterName("An Se Young").build(),
            AiEvent.builder().playerSide("LOWER").hitterName("An").build());

    private static final List<Map<String, String>> INSIGHTS = List.of(
            Map.of("category", "Diễn biến trận", "target", "General", "insight",
                    "Cuối video, ván 1: An Se Young 41–33 An, An Se Young đang dẫn (đọc từ bảng điểm trên video). "
                            + "An Se Young: thiên về tấn công; An: lối đánh cân bằng."),
            Map.of("category", "Lối đánh", "target", "An Se Young", "insight", "33% số cú của An Se Young là cú tấn công."));

    private static Match match(String upperPlayer) {
        return Match.builder().playerAName("An Se Young").playerBName("An").upperPlayer(upperPlayer).startGame(1).build();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, String>> current(Match match, MatchResult result) {
        return (List<Map<String, String>>) CoachInsightText.current(INSIGHTS, match, EVENTS, result);
    }

    @Test
    void unchangedMatchKeepsTheText() {
        assertThat(current(match("PLAYER_A"), null)).isEqualTo(INSIGHTS);
    }

    @Test
    void swappingTheHalvesSwapsBothNames() {
        List<Map<String, String>> updated = current(match("PLAYER_B"), null);

        assertThat(updated.get(1)).containsEntry("target", "An").containsEntry("insight", "33% số cú của An là cú tấn công.");
        assertThat(updated.get(0).get("insight")).endsWith("An: thiên về tấn công; An Se Young: lối đánh cân bằng.");
    }

    @Test
    void aChangeOfEndsKeepsTheNames() {
        List<AiEvent> events = List.of(EVENTS.get(0), EVENTS.get(1),
                AiEvent.builder().playerSide("LOWER").hitterName("An Se Young").build(),
                AiEvent.builder().playerSide("UPPER").hitterName("An").build(),
                AiEvent.builder().playerSide("LOWER").hitterName("An Se Young").build(),
                AiEvent.builder().playerSide("UPPER").hitterName("An").build());

        assertThat(CoachInsightText.current(INSIGHTS, match("PLAYER_A"), events, null)).isEqualTo(INSIGHTS);
    }

    @Test
    void theScoreIsTheOneOfTheMatchCard() {
        MatchResult won = new MatchResult(List.of(new MatchResult.GameScore(18, 21, true),
                new MatchResult.GameScore(21, 15, true), new MatchResult.GameScore(12, 21, true)), "PLAYER_B", 90);
        assertThat(current(match("PLAYER_A"), won).get(0).get("insight")).startsWith(
                "An thắng An Se Young 21–18, 15–21, 21–12 (đọc từ bảng điểm trên video). An Se Young: thiên");

        MatchResult running = new MatchResult(List.of(new MatchResult.GameScore(5, 8, false)), null, 9);
        Match fromGameTwo = match("PLAYER_A");
        fromGameTwo.setStartGame(2);
        assertThat(current(fromGameTwo, running).get(0).get("insight")).startsWith(
                "Cuối video, ván 2: An Se Young 5–8 An, An đang dẫn (đọc từ bảng điểm trên video). ");
    }

    @Test
    void wrappedAndMissingInsights() {
        assertThat(CoachInsightText.current(null, match("PLAYER_A"), EVENTS, null)).isNull();
        assertThat(CoachInsightText.current(Map.of("insights", INSIGHTS), match("PLAYER_A"), EVENTS, null))
                .isEqualTo(Map.of("insights", INSIGHTS));
    }
}
