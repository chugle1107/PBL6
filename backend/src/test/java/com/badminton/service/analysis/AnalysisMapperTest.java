package com.badminton.service.analysis;

import com.badminton.dto.analysis.RallyResponse;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AnalysisMapperTest {

    @Test
    void usersNeverSeeWorkerPathsOrExceptions() {
        String windows = "Cannot open video stream: C:\\Users\\someone\\AppData\\Local\\Temp\\x.mp4";
        assertThat(AnalysisMapper.userMessage(windows)).doesNotContain("Users");
        assertThat(AnalysisMapper.userMessage("No such file: '/tmp/abc/x.mp4'")).doesNotContain("/tmp");
        assertThat(AnalysisMapper.userMessage("ValueError: bad shape")).doesNotContain("ValueError");
    }

    @Test
    void messagesWrittenForUsersStay() {
        String message = "Video dài 90 phút, vượt giới hạn 1.5 GB (480p/720p). Hãy chọn một đoạn.";
        assertThat(AnalysisMapper.userMessage(message)).isEqualTo(message);
        assertThat(AnalysisMapper.userMessage(null)).isNull();
    }

    @Test
    void onlyRalliesOfTheMatchCount() {
        assertThat(AnalysisMapper.countsInMatch(RallyResponse.builder().winnerSide("UPPER").build())).isTrue();
        assertThat(AnalysisMapper.countsInMatch(
                RallyResponse.builder().winnerSide("UNKNOWN").winnerUncertain(true).build())).isTrue();
        assertThat(AnalysisMapper.countsInMatch(RallyResponse.builder().winnerSide("INCOMPLETE").build())).isFalse();
        assertThat(AnalysisMapper.countsInMatch(
                RallyResponse.builder().winnerSide("UPPER").afterMatch(true).build())).isFalse();
    }
}
