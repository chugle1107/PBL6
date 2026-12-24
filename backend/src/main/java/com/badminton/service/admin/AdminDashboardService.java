package com.badminton.service.admin;

import com.badminton.dto.admin.AdminDashboardResponse;
import com.badminton.repository.match.MatchRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class AdminDashboardService {

    private final MatchRepository matchRepository;

    @Transactional(readOnly = true)
    public AdminDashboardResponse getDashboardMetrics() {
        MatchRepository.DashboardCounts c = matchRepository.dashboardCounts();
        long totalUsers = c.getTotalUsers();
        long activeUsers = c.getActiveUsers();
        long lockedUsers = c.getLockedUsers();

        long totalMatches = c.getTotalMatches();
        long publishedMatches = c.getPublishedMatches();
        long analyzedMatches = c.getAnalyzedMatches();
        long readyMatches = c.getReadyMatches();
        long analyzingMatches = c.getAnalyzingMatches();
        long draftMatches = c.getDraftMatches();
        long deletedMatches = c.getDeletedMatches();

        long totalAiAnalyses = c.getTotalAi();
        long completedAi = c.getCompletedAi();
        long failedAi = c.getFailedAi() + c.getUnsupportedAi();
        long processingAi = c.getProcessingAi() + c.getQueuedAi();
        long cancelledAi = c.getCancelledAi();

        long finishedOrFailed = completedAi + failedAi;
        double aiSuccessRate = finishedOrFailed > 0
                ? Math.round((completedAi * 1000.0) / finishedOrFailed) / 10.0
                : 100.0;

        Map<String, Long> matchBreakdown = new LinkedHashMap<>();
        matchBreakdown.put("PUBLISHED", publishedMatches);
        matchBreakdown.put("ANALYZED", analyzedMatches);
        matchBreakdown.put("READY", readyMatches);
        matchBreakdown.put("ANALYZING", analyzingMatches);
        matchBreakdown.put("DRAFT", draftMatches);
        matchBreakdown.put("DELETED", deletedMatches);

        Map<String, Long> aiBreakdown = new LinkedHashMap<>();
        aiBreakdown.put("COMPLETED", completedAi);
        aiBreakdown.put("PROCESSING_OR_QUEUED", processingAi);
        aiBreakdown.put("PROCESSING", c.getProcessingAi());
        aiBreakdown.put("QUEUED", c.getQueuedAi());
        aiBreakdown.put("UNSUPPORTED", c.getUnsupportedAi());
        aiBreakdown.put("FAILED", failedAi);
        aiBreakdown.put("CANCELLED", cancelledAi);

        return AdminDashboardResponse.builder()
                .totalUsers(totalUsers)
                .activeUsers(activeUsers)
                .lockedUsers(lockedUsers)
                .totalMatches(totalMatches)
                .publishedMatches(publishedMatches)
                .analyzedMatches(analyzedMatches)
                .analyzedMatchesOfRealUsers(c.getAnalyzedByRealUsers())
                .draftMatches(draftMatches)
                .deletedMatches(deletedMatches)
                .totalAiAnalyses(totalAiAnalyses)
                .completedAiAnalyses(completedAi)
                .failedAiAnalyses(failedAi)
                .failedCurrentAnalyses(c.getFailedCurrentAi())
                .processingAiAnalyses(processingAi)
                .aiSuccessRate(aiSuccessRate)
                .matchStatusBreakdown(matchBreakdown)
                .aiStatusBreakdown(aiBreakdown)
                .sharedReports(c.getSharedReports())
                .sharedNotes(c.getSharedNotes())
                .highlightReels(c.getHighlightReels())
                .build();
    }
}

