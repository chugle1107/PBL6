package com.badminton.service.video;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

class VideoUploadChecksTest {

    private static final String UUID = "123e4567-e89b-12d3-a456-426614174000";

    @Test
    void onlyAFileWithAnMp4HeaderIsAccepted() {
        assertThat(VideoService.looksLikeMp4("\0\0\0\u0018ftypmp42".getBytes(StandardCharsets.ISO_8859_1))).isTrue();
        assertThat(VideoService.looksLikeMp4("not a video 123".getBytes(StandardCharsets.UTF_8))).isFalse();
        assertThat(VideoService.looksLikeMp4(new byte[3])).isFalse();
        assertThat(VideoService.looksLikeMp4(null)).isFalse();
    }

    @Test
    void partsCoverTheWholeFile() {
        long part = VideoService.PART_SIZE;
        assertThat(VideoService.partSizes(part)).containsExactly(part);
        assertThat(VideoService.partSizes(2 * part + 5)).containsExactly(part, part, 5L);
    }

    @Test
    void anUploadPathMustBelongToTheMatch() {
        assertThat(VideoService.isUploadPathOf(7L, "matches/7/" + UUID + ".mp4")).isTrue();
        assertThat(VideoService.isUploadPathOf(7L, "matches/8/" + UUID + ".mp4")).isFalse();
        assertThat(VideoService.isUploadPathOf(7L, "matches/7/../8/" + UUID + ".mp4")).isFalse();
        assertThat(VideoService.isUploadPathOf(7L, null)).isFalse();
    }
}
