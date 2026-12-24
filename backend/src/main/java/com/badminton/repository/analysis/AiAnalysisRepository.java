package com.badminton.repository.analysis;

import com.badminton.entity.analysis.AiAnalysis;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface AiAnalysisRepository extends JpaRepository<AiAnalysis, Long> {

    Optional<AiAnalysis> findByMatchIdAndIsCurrentTrue(Long matchId);

    List<AiAnalysis> findByMatchIdOrderByCreatedAtDesc(Long matchId);

    Optional<AiAnalysis> findTopByMatchIdOrderByCreatedAtDesc(Long matchId);

    /** The current analysis of the match, or its latest one when none is marked current. */
    default Optional<AiAnalysis> findCurrentOrLatest(Long matchId) {
        return findByMatchIdAndIsCurrentTrue(matchId).or(() -> findTopByMatchIdOrderByCreatedAtDesc(matchId));
    }

    @EntityGraph(attributePaths = {"match", "match.owner", "video"})
    Page<AiAnalysis> findAllByOrderByCreatedAtDesc(Pageable pageable);

    @EntityGraph(attributePaths = {"match", "match.owner", "video"})
    Page<AiAnalysis> findByStatusIgnoreCaseOrderByCreatedAtDesc(String status, Pageable pageable);

    /** Runs whose result the match still uses, bin left out: the failures an admin can act on. */
    @EntityGraph(attributePaths = {"match", "match.owner", "video"})
    Page<AiAnalysis> findByStatusIgnoreCaseAndIsCurrentTrueAndMatchDeletedAtIsNullOrderByCreatedAtDesc(
            String status, Pageable pageable);

    interface MatchAnalysisStatus {
        Long getMatchId();

        String getStatus();
    }

    @Query("SELECT a.match.id AS matchId, a.status AS status FROM AiAnalysis a "
            + "WHERE a.isCurrent = true AND a.match.id IN :matchIds")
    List<MatchAnalysisStatus> findCurrentStatuses(@Param("matchIds") Collection<Long> matchIds);

    long countByStatusIgnoreCase(String status);

    /** Up to 0.3 MB and shown only in the statistics tab, so it is not a field of AiAnalysis. */
    @Query(value = "SELECT CAST(structured_tactics AS text) FROM ai_analyses WHERE id = :id", nativeQuery = true)
    String findStructuredTactics(@Param("id") Long id);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE AiAnalysis a SET a.isCurrent = false WHERE a.match.id = :matchId")
    void demoteAllCurrentByMatchId(@Param("matchId") Long matchId);

    /** Current analyses that ended after {@code since} and whose owner has not been emailed yet. */
    @EntityGraph(attributePaths = {"match", "match.owner"})
    @Query("SELECT a FROM AiAnalysis a WHERE a.notifiedAt IS NULL AND a.isCurrent = true "
            + "AND a.status IN ('COMPLETED', 'FAILED') AND a.updatedAt > :since "
            + "AND a.match.deletedAt IS NULL ORDER BY a.updatedAt")
    List<AiAnalysis> findAwaitingNotification(@Param("since") OffsetDateTime since, Pageable pageable);

    /** Returns 1 to the only caller that may send the email of this analysis. */
    @Transactional
    @Modifying
    @Query("UPDATE AiAnalysis a SET a.notifiedAt = :now WHERE a.id = :id AND a.notifiedAt IS NULL")
    int claimNotification(@Param("id") Long id, @Param("now") OffsetDateTime now);

    /**
     * Sets only the viewer focus of a running analysis. A targeted update, because the GPU
     * worker writes progress columns and the final status of the same row concurrently.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            "UPDATE AiAnalysis a SET a.focusSeconds = :seconds, a.focusRequestedAt = :requestedAt "
                    + "WHERE a.id = :id AND a.status IN ('QUEUED', 'PROCESSING')")
    int updateFocusIfRunning(
            @Param("id") Long id,
            @Param("seconds") BigDecimal seconds,
            @Param("requestedAt") OffsetDateTime requestedAt);
}

