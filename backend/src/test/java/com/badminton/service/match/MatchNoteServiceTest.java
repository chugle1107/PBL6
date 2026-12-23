package com.badminton.service.match;

import com.badminton.common.exception.ApiException;
import com.badminton.dto.match.MatchNoteDtos.CreateNote;
import com.badminton.dto.match.MatchNoteDtos.SharedNotes;
import com.badminton.dto.video.VideoResponse;
import com.badminton.entity.match.Match;
import com.badminton.entity.match.MatchNote;
import com.badminton.entity.match.MatchNoteShare;
import com.badminton.entity.user.User;
import com.badminton.repository.match.MatchNoteRepository;
import com.badminton.repository.match.MatchNoteShareRepository;
import com.badminton.repository.user.UserRepository;
import com.badminton.service.video.VideoService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class MatchNoteServiceTest {

    private static final String COACH = "coach@badminton.vn";

    @Mock private MatchNoteRepository notes;
    @Mock private MatchNoteShareRepository shares;
    @Mock private UserRepository users;
    @Mock private MatchAccessService access;
    @Mock private VideoService videos;
    @InjectMocks private MatchNoteService service;

    private final User coach = User.builder().id(1L).email(COACH).fullName("HLV Minh").build();
    private Match match;

    @BeforeEach
    void setUp() {
        match = Match.builder().id(7L).status("ANALYZED").playerAName("A").playerBName("B").build();
        when(access.findActive(7L)).thenReturn(match);
        when(users.findByEmail(COACH)).thenReturn(Optional.of(coach));
        when(notes.save(any())).thenAnswer(i -> i.getArgument(0));
    }

    private void cannotWatch() {
        doThrow(ApiException.forbidden("no")).when(access).requireOwnerOrAdmin(match, COACH);
    }

    @Test
    void aNoteKeepsItsTimeAndTrimmedText() {
        var note = service.create(7L, COACH, new CreateNote(new BigDecimal("616"), "  lùi chân chậm "));
        assertThat(note.body()).isEqualTo("lùi chân chậm");
        assertThat(note.timeSeconds()).isEqualByComparingTo("616");
    }

    @Test
    void someoneElsesUnpublishedMatchTakesNoNotesButAPublishedOneDoes() {
        cannotWatch();
        CreateNote request = new CreateNote(BigDecimal.ONE, "x");
        assertThatThrownBy(() -> service.create(7L, COACH, request)).isInstanceOf(ApiException.class);
        verify(notes, never()).save(any());

        match.setStatus("PUBLISHED");
        assertThat(service.create(7L, COACH, request).body()).isEqualTo("x");
    }

    @Test
    void onlyTheAuthorCanDeleteANote() {
        when(notes.findByIdAndMatchIdAndAuthorId(5L, 7L, 1L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.delete(7L, 5L, COACH))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
        verify(notes, never()).delete(any());
    }

    @Test
    void theAdminTurnsOffAnyonesLinkAndLearnsTheMatch() {
        MatchNoteShare share = MatchNoteShare.builder().id(4L).match(match).author(coach).token("t").build();
        when(shares.findById(4L)).thenReturn(Optional.of(share));

        assertThat(service.revokeShareForAdmin(4L)).isEqualTo(7L);
        verify(shares).delete(share);
        verify(notes, never()).delete(any());
    }

    @Test
    void theLinkShowsTheAuthorsNotesUntilTheyLoseTheMatch() {
        when(shares.findByToken("t")).thenReturn(Optional.of(
                MatchNoteShare.builder().match(match).author(coach).token("t").build()));
        when(videos.getVideoByMatchId(7L, COACH)).thenReturn(VideoResponse.builder().youtubeVideoId("yt").build());
        when(notes.findByMatchIdAndAuthorIdOrderByTimeSecondsAscIdAsc(7L, 1L)).thenReturn(List.of(
                MatchNote.builder().id(3L).timeSeconds(BigDecimal.TEN).body("n").build()));

        SharedNotes shared = service.getShared("t");
        assertThat(shared.authorName()).isEqualTo("HLV Minh");
        assertThat(shared.notes()).hasSize(1);

        cannotWatch();
        assertThatThrownBy(() -> service.getShared("t"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getCode()).isEqualTo("ERR_NOTES_LINK_NOT_FOUND"));
    }
}
