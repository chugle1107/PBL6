package com.badminton.service.admin;

import com.badminton.dto.admin.AdminUserOverviewResponse;
import com.badminton.repository.admin.AdminStatsRepository;
import com.badminton.repository.match.MatchRepository;
import com.badminton.service.match.MatchService;
import com.badminton.service.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** The drawer the admin opens on an account. */
@Service
@RequiredArgsConstructor
public class AdminUserOverviewService {

    private static final int RECENT_MATCHES = 5;

    private final UserService userService;
    private final MatchService matchService;
    private final MatchRepository matchRepository;
    private final AdminStatsRepository stats;
    private final AdminAuditService auditService;

    @Transactional(readOnly = true)
    public AdminUserOverviewResponse overview(Long userId) {
        var user = userService.getUserByIdForAdmin(userId); // 404 when there is no such account
        var recent = matchRepository.findByOwnerIdAndDeletedAtIsNull(userId,
                PageRequest.of(0, RECENT_MATCHES, Sort.by(Sort.Direction.DESC, "createdAt"))).getContent();
        return new AdminUserOverviewResponse(
                user,
                stats.matchesOf(userId),
                stats.publishedMatchesOf(userId),
                stats.analysesOf(userId, List.of("COMPLETED")),
                stats.analysesOf(userId, List.of("FAILED", "UNSUPPORTED")),
                stats.highlightsOf(userId),
                stats.sharedReportsOf(userId),
                stats.coachQuestionsOf(userId),
                stats.lastActiveOf(userId),
                matchService.mapToMatchResponses(recent),
                auditService.historyOf(AdminAuditService.USER, userId));
    }
}
