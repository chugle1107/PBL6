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
        return ScoutingPlanBuilder.build(opponent, null, List.of()).keys().stream().map(KeyPoint::title).toList();
    }

    @Test
    void theStrokeToDenyIsNeverTheStrokeToForce() {
        assertThat(titles(new StrokeStat("SMASH", 40, 9, 8), new StrokeStat("LIFT", 30, 0, 5)))
                .containsExactly("Ép đối thủ phải hất cầu", "Phòng bị cú đập cầu");
    }

    @Test
    void withNoOtherWeakStrokeOnlyTheWarningStays() {
        assertThat(titles(new StrokeStat("SMASH", 40, 9, 8))).containsExactly("Phòng bị cú đập cầu");
    }
}
