package com.badminton.dto.admin;

import java.time.OffsetDateTime;

/** One user's notes on a match, open to anyone with the link. */
public record AdminSharedNotesResponse(
        Long id,
        Long matchId,
        String playerAName,
        String playerBName,
        String authorEmail,
        String authorName,
        String shareToken,
        OffsetDateTime createdAt
) {
}
