package com.badminton.repository.admin;

import com.badminton.entity.coach.ChatMessage;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

/**
 * The read-only numbers behind the admin overview, the system health card and a user's summary. Plain
 * JPQL, so it runs on PostgreSQL and on the H2 of the tests alike; grouping by day happens in the service,
 * in Vietnamese time.
 */
@Repository
public class AdminStatsRepository {

    private static final List<String> FINISHED = List.of("COMPLETED", "FAILED", "UNSUPPORTED");
    private static final List<String> WORKER_WRITTEN = List.of("PROCESSING", "COMPLETED", "FAILED", "UNSUPPORTED");

    @PersistenceContext
    private EntityManager em;

    /** One finished analysis: when it ran, how it ended, how long its video was. */
    public record FinishedAnalysis(String status, OffsetDateTime startedAt, OffsetDateTime completedAt,
                                   OffsetDateTime updatedAt, BigDecimal videoSeconds) {
        public OffsetDateTime finishedAt() {
            return completedAt != null ? completedAt : updatedAt;
        }
    }

    public List<OffsetDateTime> usersCreatedSince(OffsetDateTime since) {
        return em.createQuery("SELECT u.createdAt FROM User u WHERE u.createdAt >= :since", OffsetDateTime.class)
                .setParameter("since", since).getResultList();
    }

    public List<OffsetDateTime> matchesCreatedSince(OffsetDateTime since) {
        return em.createQuery("SELECT m.createdAt FROM Match m WHERE m.createdAt >= :since", OffsetDateTime.class)
                .setParameter("since", since).getResultList();
    }

    public List<OffsetDateTime> coachQuestionsSince(OffsetDateTime since) {
        return em.createQuery("SELECT c.createdAt FROM ChatMessage c WHERE c.senderRole = :role AND c.createdAt >= :since",
                        OffsetDateTime.class)
                .setParameter("role", ChatMessage.ROLE_USER).setParameter("since", since).getResultList();
    }

    public List<FinishedAnalysis> analysesFinishedSince(OffsetDateTime since) {
        return em.createQuery("SELECT new com.badminton.repository.admin.AdminStatsRepository$FinishedAnalysis("
                                + "a.status, a.startedAt, a.completedAt, a.updatedAt, a.videoDurationSeconds) "
                                + "FROM AiAnalysis a WHERE a.status IN :finished AND a.updatedAt >= :since",
                        FinishedAnalysis.class)
                .setParameter("finished", FINISHED).setParameter("since", since).getResultList();
    }

    /** The last time the GPU worker wrote to an analysis (progress, result or failure). */
    public OffsetDateTime lastWorkerWrite() {
        return em.createQuery("SELECT MAX(a.updatedAt) FROM AiAnalysis a WHERE a.status IN :written", OffsetDateTime.class)
                .setParameter("written", WORKER_WRITTEN).getSingleResult();
    }

    public OffsetDateTime oldestQueued() {
        return em.createQuery("SELECT MIN(a.createdAt) FROM AiAnalysis a WHERE a.status = 'QUEUED'", OffsetDateTime.class)
                .getSingleResult();
    }

    /** [count, bytes] of the videos uploaded to our storage (YouTube matches take none). */
    public long[] uploadedVideos() {
        Object[] row = em.createQuery("SELECT COUNT(v), COALESCE(SUM(v.fileSize), 0) FROM Video v "
                + "WHERE v.videoSourceType <> 'YOUTUBE'", Object[].class).getSingleResult();
        return new long[]{((Number) row[0]).longValue(), ((Number) row[1]).longValue()};
    }

    public long youtubeVideos() {
        return em.createQuery("SELECT COUNT(v) FROM Video v WHERE v.videoSourceType = 'YOUTUBE'", Long.class).getSingleResult();
    }

    /** [count, bytes] of the finished highlight reels. */
    public long[] renderedHighlights() {
        Object[] row = em.createQuery("SELECT COUNT(h), COALESCE(SUM(h.fileSize), 0) FROM HighlightReel h "
                + "WHERE h.status = 'COMPLETED'", Object[].class).getSingleResult();
        return new long[]{((Number) row[0]).longValue(), ((Number) row[1]).longValue()};
    }

    // --- One user's summary -------------------------------------------------------------------------

    public long matchesOf(Long userId) {
        return em.createQuery("SELECT COUNT(m) FROM Match m WHERE m.owner.id = :id AND m.deletedAt IS NULL", Long.class)
                .setParameter("id", userId).getSingleResult();
    }

    public long publishedMatchesOf(Long userId) {
        return em.createQuery("SELECT COUNT(m) FROM Match m WHERE m.owner.id = :id AND m.deletedAt IS NULL "
                        + "AND m.status = 'PUBLISHED'", Long.class)
                .setParameter("id", userId).getSingleResult();
    }

    public long analysesOf(Long userId, List<String> statuses) {
        return em.createQuery("SELECT COUNT(a) FROM AiAnalysis a WHERE a.match.owner.id = :id AND a.status IN :statuses", Long.class)
                .setParameter("id", userId).setParameter("statuses", statuses).getSingleResult();
    }

    public long highlightsOf(Long userId) {
        return em.createQuery("SELECT COUNT(h) FROM HighlightReel h WHERE h.owner.id = :id", Long.class)
                .setParameter("id", userId).getSingleResult();
    }

    public long sharedReportsOf(Long userId) {
        return em.createQuery("SELECT COUNT(r) FROM ScoutingReport r WHERE r.owner.id = :id AND r.shareToken IS NOT NULL", Long.class)
                .setParameter("id", userId).getSingleResult();
    }

    public long coachQuestionsOf(Long userId) {
        return em.createQuery("SELECT COUNT(c) FROM ChatMessage c, ChatSession s WHERE c.sessionId = s.id "
                        + "AND s.userId = :id AND c.senderRole = :role", Long.class)
                .setParameter("id", userId).setParameter("role", ChatMessage.ROLE_USER).getSingleResult();
    }

    /** Signing in and renewing a session both issue a refresh token, so the newest one is the last time they were active. */
    public OffsetDateTime lastActiveOf(Long userId) {
        return em.createQuery("SELECT MAX(t.createdAt) FROM RefreshToken t WHERE t.user.id = :id", OffsetDateTime.class)
                .setParameter("id", userId).getSingleResult();
    }
}
