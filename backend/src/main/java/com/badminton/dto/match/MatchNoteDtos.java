package com.badminton.dto.match;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

/** Requests and responses of the coach's notes on a match video. */
public final class MatchNoteDtos {

    private MatchNoteDtos() {
    }

    public record CreateNote(
            @NotNull(message = "Thiếu thời điểm của ghi chú")
            @DecimalMin(value = "0", message = "Thời điểm không hợp lệ")
            @DecimalMax(value = "86400", message = "Thời điểm không hợp lệ")
            BigDecimal timeSeconds,
            @NotBlank(message = "Ghi chú không được để trống")
            @Size(max = 500, message = "Ghi chú tối đa 500 ký tự")
            String body
    ) {
    }

    public record UpdateNote(
            @NotBlank(message = "Ghi chú không được để trống")
            @Size(max = 500, message = "Ghi chú tối đa 500 ký tự")
            String body
    ) {
    }

    public record Note(Long id, BigDecimal timeSeconds, String body, OffsetDateTime createdAt) {
    }

    /** The viewer's own notes; shareToken is null while the link is off. */
    public record MyNotes(List<Note> notes, String shareToken) {
    }

    /** What a share link shows: no ids of the author, no analysis. */
    public record SharedNotes(
            String authorName,
            String title,
            String playerAName,
            String playerBName,
            LocalDate matchDate,
            String youtubeVideoId,
            String videoUrl,
            List<Note> notes
    ) {
    }
}
