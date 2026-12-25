package com.badminton.repository.match;

import com.badminton.entity.match.MatchNoteShare;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface MatchNoteShareRepository extends JpaRepository<MatchNoteShare, Long> {

    Optional<MatchNoteShare> findByMatchIdAndAuthorId(Long matchId, Long authorId);

    @EntityGraph(attributePaths = "author")
    Optional<MatchNoteShare> findByToken(String token);

    /** Every link that still opens (its match is not in the trash), for the admin; match and author come in the same query. */
    @EntityGraph(attributePaths = {"match", "author"})
    Page<MatchNoteShare> findByMatchDeletedAtIsNull(Pageable pageable);
}
