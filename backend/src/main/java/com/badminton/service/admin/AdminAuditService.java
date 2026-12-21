package com.badminton.service.admin;

import com.badminton.dto.admin.AdminAuditEntryResponse;
import com.badminton.dto.admin.PagedResponse;
import com.badminton.entity.admin.AdminAuditLog;
import com.badminton.entity.match.Match;
import com.badminton.repository.admin.AdminAuditLogRepository;
import com.badminton.repository.analysis.AiAnalysisRepository;
import com.badminton.repository.highlight.HighlightReelRepository;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.scouting.ScoutingReportRepository;
import com.badminton.repository.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * The admin log. Controllers call {@link #label} before an action (a deleted target has no name to look up
 * afterwards) and {@link #record} once the action succeeded, so a failed action leaves no line.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AdminAuditService {

    public static final String MATCH = "MATCH";
    public static final String USER = "USER";
    public static final String ANALYSIS = "ANALYSIS";
    public static final String REPORT = "REPORT";
    public static final String HIGHLIGHT = "HIGHLIGHT";
    public static final String ROLE = "ROLE";

    private static final int LABEL_MAX = 300;

    private final AdminAuditLogRepository auditRepository;
    private final MatchRepository matchRepository;
    private final UserRepository userRepository;
    private final AiAnalysisRepository aiAnalysisRepository;
    private final ScoutingReportRepository scoutingReportRepository;
    private final HighlightReelRepository highlightReelRepository;

    /** A readable name for the target, or null when it cannot be found. */
    @Transactional(readOnly = true)
    public String label(String targetType, Long targetId) {
        if (targetId == null) return null;
        String label = switch (targetType) {
            case MATCH -> matchRepository.findById(targetId).map(AdminAuditService::players).orElse(null);
            case USER -> userRepository.findById(targetId).map(u -> u.getEmail()).orElse(null);
            case ANALYSIS -> aiAnalysisRepository.findById(targetId)
                    .map(a -> a.getMatch() != null ? players(a.getMatch()) : null).orElse(null);
            case REPORT -> scoutingReportRepository.findById(targetId).map(r -> r.getTitle()).orElse(null);
            case HIGHLIGHT -> highlightReelRepository.findById(targetId).map(h -> h.getTitle()).orElse(null);
            default -> null;
        };
        return label == null ? null : truncate(label);
    }

    /**
     * Writes one line. A failure here is logged and swallowed: the admin's action already happened. No
     * transaction of its own, so a failed insert cannot mark a surrounding one rollback-only.
     */
    public void record(String adminEmail, String action, String targetType, Long targetId, String targetLabel, String detail) {
        try {
            auditRepository.save(AdminAuditLog.builder()
                    .adminEmail(adminEmail == null || adminEmail.isBlank() ? "unknown" : adminEmail)
                    .action(action)
                    .targetType(targetType)
                    .targetId(targetId)
                    .targetLabel(targetLabel == null ? label(targetType, targetId) : targetLabel)
                    .detail(detail == null || detail.isBlank() ? null : detail.trim())
                    .build());
        } catch (RuntimeException e) {
            log.warn("Could not write admin log {} {} #{}: {}", action, targetType, targetId, e.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public PagedResponse<AdminAuditEntryResponse> list(String targetType, int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
        return PagedResponse.of(targetType == null || targetType.isBlank() || "ALL".equalsIgnoreCase(targetType)
                        ? auditRepository.findAllByOrderByCreatedAtDescIdDesc(pageable)
                        : auditRepository.findByTargetTypeOrderByCreatedAtDescIdDesc(targetType.toUpperCase(), pageable),
                AdminAuditEntryResponse::of);
    }

    @Transactional(readOnly = true)
    public List<AdminAuditEntryResponse> historyOf(String targetType, Long targetId) {
        return auditRepository.findTop20ByTargetTypeAndTargetIdOrderByCreatedAtDescIdDesc(targetType, targetId)
                .stream().map(AdminAuditEntryResponse::of).toList();
    }

    private static String players(Match m) {
        return m.getPlayerAName() + " gặp " + m.getPlayerBName();
    }

    private static String truncate(String s) {
        return s.length() <= LABEL_MAX ? s : s.substring(0, LABEL_MAX - 1) + "…";
    }
}
