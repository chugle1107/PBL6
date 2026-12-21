package com.badminton.service.admin;

import com.badminton.config.RabbitMQConfig;
import com.badminton.dto.admin.AdminTrendsResponse;
import com.badminton.dto.admin.SystemHealthResponse;
import com.badminton.repository.admin.AdminStatsRepository;
import com.badminton.repository.admin.AdminStatsRepository.FinishedAnalysis;
import com.badminton.repository.analysis.AiAnalysisRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.amqp.core.QueueInformation;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** The system health card and the day-by-day activity of the admin overview. */
@Slf4j
@Service
@RequiredArgsConstructor
public class AdminSystemService {

    /** The days of the activity charts are Vietnamese days, whatever zone the server runs in. */
    public static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final AdminStatsRepository stats;
    private final AiAnalysisRepository aiAnalysisRepository;
    private final AmqpAdmin amqpAdmin;

    @Transactional(readOnly = true)
    public SystemHealthResponse health() {
        boolean reachable = true;
        String brokerError = null;
        SystemHealthResponse.QueueState ai = null;
        SystemHealthResponse.QueueState media = null;
        try {
            ai = queue(RabbitMQConfig.QUEUE_NAME);
            media = queue(RabbitMQConfig.MEDIA_QUEUE_NAME);
        } catch (AmqpException e) {
            reachable = false;
            brokerError = e.getMessage();
            log.warn("Admin health: RabbitMQ unreachable: {}", e.getMessage());
        }

        List<Long> perAnalysis = new ArrayList<>();
        List<Double> perVideoMinute = new ArrayList<>();
        for (FinishedAnalysis a : stats.analysesFinishedSince(OffsetDateTime.now().minusDays(30))) {
            if (!"COMPLETED".equals(a.status()) || a.startedAt() == null || a.completedAt() == null) continue;
            long seconds = Duration.between(a.startedAt(), a.completedAt()).getSeconds();
            if (seconds <= 0) continue;
            perAnalysis.add(seconds);
            if (a.videoSeconds() != null && a.videoSeconds().doubleValue() > 0) {
                perVideoMinute.add(seconds / (a.videoSeconds().doubleValue() / 60.0));
            }
        }

        long[] videos = stats.uploadedVideos();
        long[] reels = stats.renderedHighlights();
        return new SystemHealthResponse(
                reachable,
                brokerError,
                ai,
                media,
                aiAnalysisRepository.countByStatusIgnoreCase("PROCESSING"),
                aiAnalysisRepository.countByStatusIgnoreCase("QUEUED"),
                stats.oldestQueued(),
                stats.lastWorkerWrite(),
                median(perAnalysis.stream().map(Long::doubleValue).toList()),
                median(perVideoMinute),
                perAnalysis.size(),
                new SystemHealthResponse.Storage(videos[0], videos[1], stats.youtubeVideos(), reels[0], reels[1]),
                OffsetDateTime.now());
    }

    @Transactional(readOnly = true)
    public AdminTrendsResponse trends(int requestedDays) {
        int days = Math.max(7, Math.min(requestedDays, 90));
        LocalDate today = LocalDate.now(ZONE);
        LocalDate first = today.minusDays(days - 1L);
        OffsetDateTime since = first.atStartOfDay(ZONE).toOffsetDateTime();

        Map<LocalDate, Long> users = countByDay(stats.usersCreatedSince(since), t -> t);
        Map<LocalDate, Long> matches = countByDay(stats.matchesCreatedSince(since), t -> t);
        Map<LocalDate, Long> coach = countByDay(stats.coachQuestionsSince(since), t -> t);
        List<FinishedAnalysis> finished = stats.analysesFinishedSince(since);
        Map<LocalDate, Long> completed = countByDay(
                finished.stream().filter(a -> "COMPLETED".equals(a.status())).toList(), FinishedAnalysis::finishedAt);
        Map<LocalDate, Long> failed = countByDay(
                finished.stream().filter(a -> !"COMPLETED".equals(a.status())).toList(), FinishedAnalysis::finishedAt);

        List<AdminTrendsResponse.Day> series = new ArrayList<>(days);
        for (LocalDate d = first; !d.isAfter(today); d = d.plusDays(1)) {
            series.add(new AdminTrendsResponse.Day(d, users.getOrDefault(d, 0L), matches.getOrDefault(d, 0L),
                    completed.getOrDefault(d, 0L), failed.getOrDefault(d, 0L), coach.getOrDefault(d, 0L)));
        }
        return new AdminTrendsResponse(days, ZONE.getId(), series);
    }

    private SystemHealthResponse.QueueState queue(String name) {
        QueueInformation info = amqpAdmin.getQueueInfo(name);
        return info == null ? null : new SystemHealthResponse.QueueState(name, info.getMessageCount(), info.getConsumerCount());
    }

    private static <T> Map<LocalDate, Long> countByDay(List<T> rows, Function<T, OffsetDateTime> when) {
        Map<LocalDate, Long> counts = new HashMap<>();
        for (T row : rows) {
            OffsetDateTime t = when.apply(row);
            if (t != null) counts.merge(t.atZoneSameInstant(ZONE).toLocalDate(), 1L, Long::sum);
        }
        return counts;
    }

    private static Double median(List<Double> values) {
        if (values.isEmpty()) return null;
        List<Double> sorted = values.stream().sorted().toList();
        int mid = sorted.size() / 2;
        return sorted.size() % 2 == 1 ? sorted.get(mid) : (sorted.get(mid - 1) + sorted.get(mid)) / 2.0;
    }
}
