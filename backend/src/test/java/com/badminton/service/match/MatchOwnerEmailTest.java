package com.badminton.service.match;

import com.badminton.entity.match.Match;
import com.badminton.entity.user.User;
import com.badminton.repository.analysis.AiAnalysisRepository;
import com.badminton.repository.analysis.MatchStatisticRepository;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.user.UserRepository;
import com.badminton.repository.video.VideoRepository;
import com.badminton.service.storage.StorageUrls;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Anyone may read a public match, so only the admin's responses carry the owner's email. */
class MatchOwnerEmailTest {

    private final MatchRepository matches = mock(MatchRepository.class);
    private final MatchService service = new MatchService(matches, mock(MatchAccessService.class), mock(StorageUrls.class),
            mock(MatchResultService.class), mock(UserRepository.class), mock(VideoRepository.class),
            mock(AiAnalysisRepository.class), mock(MatchStatisticRepository.class));

    @BeforeEach
    void setUp() {
        User owner = User.builder().id(1L).email("owner@example.com").fullName("Chủ trận").build();
        Match match = Match.builder().id(5L).owner(owner).status("PUBLISHED").build();
        when(matches.findByIdAndStatusAndDeletedAtIsNull(5L, "PUBLISHED")).thenReturn(Optional.of(match));
        when(matches.findById(5L)).thenReturn(Optional.of(match));
    }

    @Test
    void publicMatchHidesTheOwnersEmail() {
        assertThat(service.getPublicMatchDetail(5L).getOwnerEmail()).isNull();
    }

    @Test
    void adminStillSeesTheOwnersEmail() {
        assertThat(service.getMatchByIdForAdmin(5L).getOwnerEmail()).isEqualTo("owner@example.com");
    }

    @Test
    void theRowKeepsTheOwnersEmailAfterAnAdminAction() {
        Match match = matches.findById(5L).orElseThrow();
        when(matches.findByIdAndDeletedAtIsNull(5L)).thenReturn(Optional.of(match));
        when(matches.save(match)).thenReturn(match);

        assertThat(service.unpublishMatch(5L).getOwnerEmail()).isEqualTo("owner@example.com");
        assertThat(service.restoreMatch(5L).getOwnerEmail()).isEqualTo("owner@example.com");
    }
}
