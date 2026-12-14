package com.badminton.repository.match;

import com.badminton.entity.match.MatchNote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface MatchNoteRepository extends JpaRepository<MatchNote, Long> {

    List<MatchNote> findByMatchIdAndAuthorIdOrderByTimeSecondsAscIdAsc(Long matchId, Long authorId);

    Optional<MatchNote> findByIdAndMatchIdAndAuthorId(Long id, Long matchId, Long authorId);

    long countByMatchIdAndAuthorId(Long matchId, Long authorId);
}
