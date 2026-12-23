package com.badminton.service.scouting;

import com.badminton.dto.player.PlayerProfileResponse;
import com.badminton.dto.player.PlayerProfileResponse.Radar;
import com.badminton.dto.player.PlayerProfileResponse.StrokeStat;
import com.badminton.dto.player.PlayerProfileResponse.Totals;
import com.badminton.dto.player.PlayerProfileResponse.Zones;
import com.badminton.dto.scouting.ScoutingPlan.KeyPoint;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class ScoutingPlanBuilderTest {

    private static List<String> titles(StrokeStat... strokes) {
        PlayerProfileResponse opponent = new PlayerProfileResponse("Opponent", 1, 1, null, null,
                new Totals(100, 10, 10, null), new Radar(null, null, null, null, null, null), List.of(),
                List.of(strokes), Map.of(), List.of(), List.of(), new Zones(List.of(), List.of(), List.of()),
                List.of(), List.of());
        return ScoutingPlanBuilder.build(opponent, null, List.of(), Map.of()).keys().stream().map(KeyPoint::title).toList();
    }

    @Test
    void theStrokeToDenyIsNeverTheStrokeToForce() {
        assertThat(titles(new StrokeStat("SMASH", 40, 9, 8), new StrokeStat("LIFT", 30, 0, 5)))
                .containsExactly("Ép đối thủ phải hất cầu", "Phòng bị cú đập cầu");
    }

    @Test
    void headToHeadCountsTheScoreNotTheRalliesTheAiDecided() {
        PlayerProfileResponse opponent = profile("Opponent", List.of(
                entry(1L, "Own Player", 40, 35), entry(2L, "OWN player", 3, 2), entry(3L, "Someone", 9, 9)));

        var headToHead = ScoutingPlanBuilder.build(opponent, profile("Own Player", List.of()), List.of(),
                Map.of(1L, new ScoutingPlanBuilder.MatchPoints(36, 45))).headToHead();

        // Match 1 by its score; match 2 has no result, so its decided rallies stand in.
        assertThat(headToHead.matches()).isEqualTo(2);
        assertThat(headToHead.ownWon()).isEqualTo(36 + 2);
        assertThat(headToHead.ownLost()).isEqualTo(45 + 3);
    }

    private static PlayerProfileResponse profile(String name, List<PlayerProfileResponse.MatchEntry> matches) {
        return new PlayerProfileResponse(name, 1, 1, null, null, new Totals(100, 10, 10, null),
                new Radar(null, null, null, null, null, null), List.of(), List.of(), Map.of(), List.of(), List.of(),
                new Zones(List.of(), List.of(), List.of()), List.of(), matches);
    }

    private static PlayerProfileResponse.MatchEntry entry(long id, String opponent, int won, int lost) {
        return new PlayerProfileResponse.MatchEntry(id, "Trận " + id, null, "PUBLISHED", false, true, "UPPER", opponent,
                50, won, lost, null, null, null);
    }

    @Test
    void oneMatchIsLittleDataHoweverManyRalliesItHas() {
        assertThat(qualityOf(1, 70)).isEqualTo("LOW");
        assertThat(qualityOf(2, 20)).isEqualTo("MEDIUM");
        assertThat(qualityOf(3, 60)).isEqualTo("HIGH");
    }

    private static String qualityOf(int matches, int decided) {
        PlayerProfileResponse opponent = new PlayerProfileResponse("Opponent", matches, matches, null, null,
                new Totals(100, decided, 0, null), new Radar(null, null, null, null, null, null), List.of(), List.of(),
                Map.of(), List.of(), List.of(), new Zones(List.of(), List.of(), List.of()), List.of(), List.of());
        return ScoutingPlanBuilder.build(opponent, null, List.of(), Map.of()).quality().level();
    }

    @Test
    void withNoOtherWeakStrokeOnlyTheWarningStays() {
        assertThat(titles(new StrokeStat("SMASH", 40, 9, 8))).containsExactly("Phòng bị cú đập cầu");
    }
}
