package com.badminton.dto.match;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MatchResponse {
    private Long id;
    private Long ownerId;
    /** Only in admin responses: anyone may read a public match. */
    private String ownerEmail;
    private String ownerName;
    private String playerAName;
    private String playerBName;
    private String upperPlayer;
    private String lowerPlayer;
    private LocalDate matchDate;
    private Integer startGame;
    private Integer startScoreA;
    private Integer startScoreB;
    private String title;
    private String description;
    private String source;
    private String status;
    /** Status of the current analysis; only in the admin's responses. */
    private String analysisStatus;
    private String thumbnailUrl;
    private String youtubeVideoId;
    private BigDecimal durationSeconds;
    private Integer totalStrokes;
    private Integer totalRallies;
    /** Per-player game scores and winner, from the analysed rallies; null before analysis. */
    private MatchResult result;
    private OffsetDateTime deletedAt;
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;
}
