package com.badminton.repository.match;

import com.badminton.entity.match.Match;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import static com.badminton.repository.SearchText.END;
import static com.badminton.repository.SearchText.FOLD;

import java.util.Optional;

@Repository
public interface MatchRepository extends JpaRepository<Match, Long> {

    Optional<Match> findByIdAndDeletedAtIsNull(Long id);

    /** The match with its owner in one query, for access checks. */
    @EntityGraph(attributePaths = "owner")
    Optional<Match> findWithOwnerByIdAndDeletedAtIsNull(Long id);

    @EntityGraph(attributePaths = "owner")
    Page<Match> findByOwnerIdAndDeletedAtIsNull(Long ownerId, Pageable pageable);

    @EntityGraph(attributePaths = "owner")
    Page<Match> findByOwnerIdAndStatusAndDeletedAtIsNull(Long ownerId, String status, Pageable pageable);

    @EntityGraph(attributePaths = "owner")
    Page<Match> findByStatusAndDeletedAtIsNull(String status, Pageable pageable);

    Optional<Match> findByIdAndStatusAndDeletedAtIsNull(Long id, String status);

    boolean existsByIdAndStatusAndDeletedAtIsNull(Long id, String status);

    /** LOCATE, not LIKE: a % or _ the visitor types is searched as it is. */
    @EntityGraph(attributePaths = "owner")
    @Query("SELECT m FROM Match m WHERE m.deletedAt IS NULL AND m.status = 'PUBLISHED' " +
            "AND (LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "m.title" + END + ") > 0 " +
            "OR LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "m.playerAName" + END + ") > 0 " +
            "OR LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "m.playerBName" + END + ") > 0)")
    Page<Match> searchPublicMatches(
            @Param("search") String search,
            Pageable pageable
    );

    /**
     * The admin match list: live matches, the bin or both; optionally one status; a search over player names,
     * title and the owner's email and name ("" matches all); test accounts left out when hideTest.
     */
    @EntityGraph(attributePaths = "owner")
    @Query("SELECT m FROM Match m JOIN m.owner o WHERE "
            + "((:live = true AND m.deletedAt IS NULL) OR (:bin = true AND m.deletedAt IS NOT NULL)) "
            + "AND (:status IS NULL OR m.status = :status) "
            + "AND (LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "m.playerAName" + END + ") > 0 "
            + "OR LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "m.playerBName" + END + ") > 0 "
            + "OR LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "COALESCE(m.title, '')" + END + ") > 0 "
            + "OR LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "COALESCE(o.fullName, '')" + END + ") > 0 "
            + "OR LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "o.email" + END + ") > 0) "
            + "AND (:hideTest = false OR (LOWER(o.email) NOT LIKE 'e2e%' AND LOWER(o.email) NOT LIKE '%test%@%'))")
    Page<Match> adminList(
            @Param("search") String search,
            @Param("status") String status,
            @Param("live") boolean live,
            @Param("bin") boolean bin,
            @Param("hideTest") boolean hideTest,
            Pageable pageable
    );

    long countByDeletedAtIsNull();

    long countByDeletedAtIsNotNull();

    long countByStatusAndDeletedAtIsNull(String status);

    /** Every figure of the admin dashboard in one round trip (the database is remote, so each query costs a network hop). */
    interface DashboardCounts {
        long getTotalUsers(); long getActiveUsers(); long getLockedUsers();
        long getTotalMatches(); long getPublishedMatches(); long getAnalyzedMatches(); long getReadyMatches();
        long getAnalyzingMatches(); long getDraftMatches(); long getDeletedMatches();
        long getTotalAi(); long getCompletedAi(); long getFailedAi(); long getUnsupportedAi();
        long getProcessingAi(); long getQueuedAi(); long getCancelledAi();
        long getFailedCurrentAi(); long getAnalyzedByRealUsers();
        long getSharedReports(); long getSharedNotes(); long getHighlightReels();
    }

    @Query(nativeQuery = true, value = "SELECT "
            + "u.total AS \"totalUsers\", u.active AS \"activeUsers\", u.locked AS \"lockedUsers\", "
            + "m.total AS \"totalMatches\", m.published AS \"publishedMatches\", m.analyzed AS \"analyzedMatches\", "
            + "m.ready AS \"readyMatches\", m.analyzing AS \"analyzingMatches\", m.draft AS \"draftMatches\", "
            + "m.deleted AS \"deletedMatches\", "
            + "a.total AS \"totalAi\", a.completed AS \"completedAi\", a.failed AS \"failedAi\", "
            + "a.unsupported AS \"unsupportedAi\", a.processing AS \"processingAi\", a.queued AS \"queuedAi\", "
            + "a.cancelled AS \"cancelledAi\", "
            + "(SELECT COUNT(*) FROM ai_analyses fa JOIN matches fm ON fm.id = fa.match_id WHERE fa.is_current "
            + "  AND UPPER(fa.status) = 'FAILED' AND fm.deleted_at IS NULL) AS \"failedCurrentAi\", "
            // The same test accounts adminList leaves out.
            + "(SELECT COUNT(*) FROM matches rm JOIN users ru ON ru.id = rm.owner_id WHERE rm.deleted_at IS NULL "
            + "  AND rm.status = 'ANALYZED' AND LOWER(ru.email) NOT LIKE 'e2e%' "
            + "  AND LOWER(ru.email) NOT LIKE '%test%@%') AS \"analyzedByRealUsers\", "
            + "(SELECT COUNT(*) FROM scouting_reports WHERE share_token IS NOT NULL) AS \"sharedReports\", "
            + "(SELECT COUNT(*) FROM match_note_shares ns JOIN matches nm ON nm.id = ns.match_id "
            + "  WHERE nm.deleted_at IS NULL) AS \"sharedNotes\", "
            + "(SELECT COUNT(*) FROM highlight_reels) AS \"highlightReels\" "
            + "FROM (SELECT COUNT(*) AS total, "
            + "  COUNT(*) FILTER (WHERE status = 'ACTIVE') AS active, "
            + "  COUNT(*) FILTER (WHERE status = 'LOCKED') AS locked FROM users) u, "
            + "(SELECT COUNT(*) FILTER (WHERE deleted_at IS NULL) AS total, "
            + "  COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'PUBLISHED') AS published, "
            + "  COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'ANALYZED') AS analyzed, "
            + "  COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'READY') AS ready, "
            + "  COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'ANALYZING') AS analyzing, "
            + "  COUNT(*) FILTER (WHERE deleted_at IS NULL AND status = 'DRAFT') AS draft, "
            + "  COUNT(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted FROM matches) m, "
            + "(SELECT COUNT(*) AS total, "
            + "  COUNT(*) FILTER (WHERE UPPER(status) = 'COMPLETED') AS completed, "
            + "  COUNT(*) FILTER (WHERE UPPER(status) = 'FAILED') AS failed, "
            + "  COUNT(*) FILTER (WHERE UPPER(status) = 'UNSUPPORTED') AS unsupported, "
            + "  COUNT(*) FILTER (WHERE UPPER(status) = 'PROCESSING') AS processing, "
            + "  COUNT(*) FILTER (WHERE UPPER(status) = 'QUEUED') AS queued, "
            + "  COUNT(*) FILTER (WHERE UPPER(status) = 'CANCELLED') AS cancelled FROM ai_analyses) a")
    DashboardCounts dashboardCounts();

    /**
     * Matches left in ANALYZING with no analysis still queued or running (the worker failed, a job was
     * cancelled or lost): back to ANALYZED when an earlier analysis completed, otherwise READY to analyse again.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "UPDATE matches m SET status = CASE WHEN EXISTS (SELECT 1 FROM ai_analyses a "
            + "WHERE a.match_id = m.id AND a.status = 'COMPLETED') THEN 'ANALYZED' ELSE 'READY' END, updated_at = NOW() "
            + "WHERE m.status = 'ANALYZING' AND NOT EXISTS (SELECT 1 FROM ai_analyses a "
            + "WHERE a.match_id = m.id AND a.status IN ('QUEUED', 'PROCESSING'))", nativeQuery = true)
    int releaseStuckAnalyzing();
}
