package com.badminton.service.analysis;

import com.badminton.entity.analysis.AiAnalysis;
import com.badminton.entity.match.Match;
import com.badminton.entity.user.User;
import com.badminton.entity.video.Video;
import com.badminton.repository.analysis.AiAnalysisRepository;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.user.UserRepository;
import com.badminton.repository.video.VideoRepository;
import com.badminton.service.auth.EmailService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Runs against H2, so the two queries of the notifier are checked too. */
// A database of its own: creating this context must not reset the one the other tests are using.
@SpringBootTest(properties = {"app.analysis-notification.enabled=true",
        "spring.datasource.url=jdbc:h2:mem:notifier_test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1"})
class AnalysisEmailNotifierTest {

    @Autowired private AnalysisEmailNotifier notifier;
    @Autowired private AiAnalysisRepository analyses;
    @Autowired private MatchRepository matches;
    @Autowired private VideoRepository videos;
    @Autowired private UserRepository users;
    @MockBean private EmailService emailService;

    @Test
    void emailsTheOwnerOncePerFinishedAnalysis() {
        AiAnalysis done = analysis("COMPLETED");
        AiAnalysis running = analysis("PROCESSING");

        notifier.notifyFinishedAnalyses();
        notifier.notifyFinishedAnalyses();

        String email = done.getMatch().getOwner().getEmail();
        verify(emailService, times(1)).sendAnalysisFinishedEmail(
                eq(email), eq("Owner"), eq("A - B"), eq(done.getMatch().getId()), eq(true), isNull());
        verify(emailService, never()).sendAnalysisFinishedEmail(
                eq(running.getMatch().getOwner().getEmail()), anyString(), anyString(),
                anyLong(), anyBoolean(), any());
    }

    private AiAnalysis analysis(String status) {
        User owner = users.save(User.builder()
                .email(UUID.randomUUID() + "@test.vn").passwordHash("x").fullName("Owner").build());
        Match match = matches.save(Match.builder().owner(owner).playerAName("A").playerBName("B").build());
        Video video = videos.save(Video.builder().match(match).fileName("a.mp4").storagePath("videos/a.mp4").build());
        return analyses.save(AiAnalysis.builder().match(match).video(video).status(status).build());
    }
}
