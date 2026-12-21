package com.badminton.controller.admin;

import com.badminton.config.JwtTokenProvider;
import com.badminton.config.RabbitMQConfig;
import com.badminton.entity.analysis.AiAnalysis;
import com.badminton.entity.match.Match;
import com.badminton.entity.user.User;
import com.badminton.entity.video.Video;
import com.badminton.repository.analysis.AiAnalysisRepository;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.user.UserRepository;
import com.badminton.repository.video.VideoRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.AmqpConnectException;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.amqp.core.QueueInformation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.net.ConnectException;
import java.time.OffsetDateTime;
import java.util.UUID;

import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The admin console's own endpoints, the whole way through (H2); RabbitMQ is replaced by a mock. */
@SpringBootTest
@AutoConfigureMockMvc
class AdminConsoleControllerTest {

    @Autowired private MockMvc mvc;
    @Autowired private JwtTokenProvider tokens;
    @Autowired private UserRepository users;
    @Autowired private MatchRepository matches;
    @Autowired private VideoRepository videos;
    @Autowired private AiAnalysisRepository analyses;
    @MockBean private AmqpAdmin amqpAdmin;

    private String admin;
    private String adminEmail;
    private User player;
    private Match match;
    private String tag;

    @BeforeEach
    void setUp() {
        User a = user("ROLE_ADMIN");
        adminEmail = a.getEmail();
        admin = "Bearer " + tokens.generateAccessToken(a.getId(), a.getEmail(), "ROLE_ADMIN");
        player = user("ROLE_USER");
        tag = UUID.randomUUID().toString().substring(0, 8);
        match = matches.save(Match.builder().owner(player).playerAName("Lan " + tag).playerBName("Hoa").status("ANALYZING").build());
    }

    private User user(String role) {
        return users.save(User.builder().email(UUID.randomUUID() + "@t.vn").passwordHash("x").role(role).fullName("Người chơi").build());
    }

    private AiAnalysis analysis(String status) {
        Video video = videos.save(Video.builder().match(match).fileName("v.mp4").storagePath("videos/" + tag + ".mp4")
                .status("READY").fileSize(1_000L).build());
        return analyses.save(AiAnalysis.builder().match(match).video(video).status(status).build());
    }

    @Test
    void deletingAndRestoringAMatchIsLoggedWithItsName() throws Exception {
        mvc.perform(delete("/api/admin/matches/" + match.getId()).header("Authorization", admin)).andExpect(status().isOk());
        mvc.perform(post("/api/admin/matches/" + match.getId() + "/restore").header("Authorization", admin)).andExpect(status().isOk());

        mvc.perform(get("/api/admin/audit-log?targetType=MATCH").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].action").value("MATCH_RESTORE"))
                .andExpect(jsonPath("$.data[0].adminEmail").value(adminEmail))
                .andExpect(jsonPath("$.data[0].targetLabel").value("Lan " + tag + " gặp Hoa"))
                .andExpect(jsonPath("$.data[1].action").value("MATCH_DELETE"));

        mvc.perform(get("/api/admin/matches/" + match.getId() + "/activity").header("Authorization", admin))
                .andExpect(jsonPath("$.adminHistory.length()").value(2));
    }

    @Test
    void searchFindsMatchesByPlayerAndByOwnerEmail() throws Exception {
        mvc.perform(get("/api/admin/matches").param("search", "lan " + tag).header("Authorization", admin))
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].id").value(match.getId()));
        mvc.perform(get("/api/admin/matches").param("search", player.getEmail()).param("status", "ANALYZING")
                        .header("Authorization", admin))
                .andExpect(jsonPath("$.data.length()").value(1));
        // The bin holds nothing of this player yet.
        mvc.perform(get("/api/admin/matches").param("search", player.getEmail()).param("status", "DELETED")
                        .param("includeDeleted", "true").header("Authorization", admin))
                .andExpect(jsonPath("$.data.length()").value(0));
    }

    @Test
    void testAccountsCanBeHiddenAndListsSorted() throws Exception {
        User tester = users.save(User.builder().email("e2e_" + tag + "@t.vn").passwordHash("x").fullName("E2E " + tag).build());
        Match early = matches.save(Match.builder().owner(tester).playerAName("An " + tag).playerBName("Ba")
                .matchDate(java.time.LocalDate.of(2020, 1, 1)).status("READY").build());

        // The search is the tag, so only this test's two matches count.
        mvc.perform(get("/api/admin/matches").param("search", tag).header("Authorization", admin))
                .andExpect(jsonPath("$.data.length()").value(2));
        mvc.perform(get("/api/admin/matches").param("search", tag).param("hideTest", "true").header("Authorization", admin))
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].id").value(match.getId()))
                .andExpect(jsonPath("$.data[0].ownerName").value("Người chơi"));
        mvc.perform(get("/api/admin/matches").param("search", tag).param("sort", "matchDate").param("dir", "asc")
                        .header("Authorization", admin))
                .andExpect(jsonPath("$.data[0].id").value(early.getId()));

        mvc.perform(get("/api/admin/users").param("search", tag).header("Authorization", admin))
                .andExpect(jsonPath("$.data.length()").value(1));
        mvc.perform(get("/api/admin/users").param("search", tag).param("hideTest", "true").header("Authorization", admin))
                .andExpect(jsonPath("$.data.length()").value(0));
    }

    @Test
    void lockingKeepsTheReasonInTheAccountHistory() throws Exception {
        analysis("FAILED");
        mvc.perform(put("/api/admin/users/" + player.getId() + "/status").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"LOCKED\",\"reason\":\"Đăng video vi phạm\"}"))
                .andExpect(status().isOk());

        mvc.perform(get("/api/admin/users/" + player.getId() + "/overview").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.status").value("LOCKED"))
                .andExpect(jsonPath("$.matches").value(1))
                .andExpect(jsonPath("$.failedAnalyses").value(1))
                .andExpect(jsonPath("$.recentMatches[0].id").value(match.getId()))
                .andExpect(jsonPath("$.adminHistory[0].action").value("USER_LOCK"))
                .andExpect(jsonPath("$.adminHistory[0].detail").value("Đăng video vi phạm"));
    }

    @Test
    void anAdminCancelsARunningAnalysisAndTheOwnerSeesWhoDidIt() throws Exception {
        AiAnalysis running = analysis("PROCESSING");
        mvc.perform(post("/api/admin/ai-analyses/" + running.getId() + "/cancel").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.errorMessage").value("Phiên phân tích đã bị hủy bởi quản trị viên."));
        // Cancelling twice is refused.
        mvc.perform(post("/api/admin/ai-analyses/" + running.getId() + "/cancel").header("Authorization", admin))
                .andExpect(status().isBadRequest());
    }

    @Test
    void trendsCountTodayInVietnameseTime() throws Exception {
        AiAnalysis done = analysis("COMPLETED");
        done.setStartedAt(OffsetDateTime.now().minusMinutes(10));
        done.setCompletedAt(OffsetDateTime.now());
        done.setVideoDurationSeconds(new BigDecimal("300"));
        analyses.save(done);

        mvc.perform(get("/api/admin/dashboard/trends?days=7").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days").value(7))
                .andExpect(jsonPath("$.series.length()").value(7))
                .andExpect(jsonPath("$.timeZone").value("Asia/Ho_Chi_Minh"))
                .andExpect(jsonPath("$.series[6].newMatches").value(greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.series[6].completedAnalyses").value(greaterThanOrEqualTo(1)));

        // 10 minutes of work on 5 minutes of video: 2 minutes of work per minute of video.
        mvc.perform(get("/api/admin/dashboard/system").header("Authorization", admin))
                .andExpect(jsonPath("$.timedAnalyses").value(greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.storage.uploadedVideos").value(greaterThanOrEqualTo(1)));
    }

    @Test
    void healthShowsWhetherTheWorkersListen() throws Exception {
        when(amqpAdmin.getQueueInfo(RabbitMQConfig.QUEUE_NAME)).thenReturn(new QueueInformation(RabbitMQConfig.QUEUE_NAME, 3, 1));
        when(amqpAdmin.getQueueInfo(RabbitMQConfig.MEDIA_QUEUE_NAME)).thenReturn(new QueueInformation(RabbitMQConfig.MEDIA_QUEUE_NAME, 0, 0));
        mvc.perform(get("/api/admin/dashboard/system").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.brokerReachable").value(true))
                .andExpect(jsonPath("$.aiQueue.messages").value(3))
                .andExpect(jsonPath("$.aiQueue.consumers").value(1))
                .andExpect(jsonPath("$.mediaQueue.consumers").value(0));

        when(amqpAdmin.getQueueInfo(RabbitMQConfig.QUEUE_NAME)).thenThrow(new AmqpConnectException(new ConnectException("refused")));
        mvc.perform(get("/api/admin/dashboard/system").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.brokerReachable").value(false))
                .andExpect(jsonPath("$.aiQueue").doesNotExist());
    }

    @Test
    void theNewEndpointsAreForAdminsOnly() throws Exception {
        String user = "Bearer " + tokens.generateAccessToken(player.getId(), player.getEmail(), "ROLE_USER");
        mvc.perform(get("/api/admin/dashboard/system").header("Authorization", user)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/audit-log").header("Authorization", user)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/users/" + player.getId() + "/overview").header("Authorization", user)).andExpect(status().isForbidden());
    }
}
