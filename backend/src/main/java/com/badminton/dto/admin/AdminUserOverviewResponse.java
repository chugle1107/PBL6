package com.badminton.dto.admin;

import com.badminton.dto.match.MatchResponse;
import com.badminton.dto.auth.UserResponse;

import java.time.OffsetDateTime;
import java.util.List;

/** One account as the admin sees it: what they made, how their analyses went, and what admins did to it. */
public record AdminUserOverviewResponse(
        UserResponse user,
        long matches,
        long publishedMatches,
        long completedAnalyses,
        long failedAnalyses,
        long highlightReels,
        long sharedReports,
        long coachQuestions,
        OffsetDateTime lastActiveAt,
        List<MatchResponse> recentMatches,
        List<AdminAuditEntryResponse> adminHistory
) {}
