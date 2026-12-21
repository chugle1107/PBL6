package com.badminton.service.analysis;

import com.badminton.entity.analysis.AiAnalysis;
import com.badminton.entity.match.Match;
import com.badminton.repository.analysis.AiAnalysisRepository;
import com.badminton.service.auth.EmailService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * Emails the owner of a match when its analysis ends. It reads the database because the AI worker writes the
 * final status there directly. Off by default: a backend on a developer's machine shares the production
 * database and would send links to localhost.
 */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.analysis-notification.enabled", havingValue = "true")
public class AnalysisEmailNotifier {

    /** Older results are not announced, e.g. after the server was off for days. */
    private static final int MAX_AGE_HOURS = 24;
    /** Fits the queue of the mail executor. */
    private static final int BATCH_SIZE = 20;

    private final AiAnalysisRepository analysisRepository;
    private final EmailService emailService;

    @Scheduled(initialDelay = 20_000, fixedDelay = 30_000)
    public void notifyFinishedAnalyses() {
        List<AiAnalysis> finished = analysisRepository.findAwaitingNotification(
                OffsetDateTime.now().minusHours(MAX_AGE_HOURS), PageRequest.of(0, BATCH_SIZE));
        for (AiAnalysis analysis : finished) {
            // Claimed before sending, so two backends never send the same email.
            if (analysisRepository.claimNotification(analysis.getId(), OffsetDateTime.now()) == 0) {
                continue;
            }
            try {
                send(analysis);
            } catch (Exception e) {
                log.error("Could not queue the email for analysis {}: {}", analysis.getId(), e.getMessage());
            }
        }
    }

    private void send(AiAnalysis analysis) {
        Match match = analysis.getMatch();
        String title = match.getTitle() == null || match.getTitle().isBlank()
                ? match.getPlayerAName() + " - " + match.getPlayerBName()
                : match.getTitle();
        emailService.sendAnalysisFinishedEmail(
                match.getOwner().getEmail(),
                match.getOwner().getFullName(),
                title,
                match.getId(),
                "COMPLETED".equals(analysis.getStatus()),
                analysis.getErrorMessage());
    }
}
