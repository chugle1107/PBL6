package com.badminton.service.match;

import com.badminton.common.exception.ApiException;
import com.badminton.common.exception.ErrorCodes;
import com.badminton.dto.admin.AdminSharedNotesResponse;
import com.badminton.dto.admin.PagedResponse;
import com.badminton.dto.match.MatchNoteDtos.CreateNote;
import com.badminton.dto.match.MatchNoteDtos.MyNotes;
import com.badminton.dto.match.MatchNoteDtos.Note;
import com.badminton.dto.match.MatchNoteDtos.SharedNotes;
import com.badminton.dto.match.MatchNoteDtos.UpdateNote;
import com.badminton.dto.video.VideoResponse;
import com.badminton.entity.match.Match;
import com.badminton.entity.match.MatchNote;
import com.badminton.entity.match.MatchNoteShare;
import com.badminton.entity.user.User;
import com.badminton.repository.match.MatchNoteRepository;
import com.badminton.repository.match.MatchNoteShareRepository;
import com.badminton.repository.user.UserRepository;
import com.badminton.service.video.VideoService;
import com.badminton.util.Paging;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;

/**
 * A coach's notes at moments of a match video. Anyone signed in may write them on a match they can watch
 * (their own or a published one). They are private to their author until the author turns on the share link.
 */
@Service
@RequiredArgsConstructor
public class MatchNoteService {

    static final int MAX_NOTES_PER_MATCH = 200;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final MatchNoteRepository noteRepository;
    private final MatchNoteShareRepository shareRepository;
    private final UserRepository userRepository;
    private final MatchAccessService matchAccess;
    private final VideoService videoService;

    @Transactional(readOnly = true)
    public MyNotes list(Long matchId, String email) {
        requireViewable(matchId, email);
        Long authorId = user(email).getId();
        return new MyNotes(notes(matchId, authorId),
                shareRepository.findByMatchIdAndAuthorId(matchId, authorId).map(MatchNoteShare::getToken).orElse(null));
    }

    @Transactional
    public Note create(Long matchId, String email, CreateNote request) {
        Match match = requireViewable(matchId, email);
        User author = user(email);
        if (noteRepository.countByMatchIdAndAuthorId(matchId, author.getId()) >= MAX_NOTES_PER_MATCH) {
            throw ApiException.conflict("ERR_TOO_MANY_NOTES",
                    "Mỗi trận tối đa " + MAX_NOTES_PER_MATCH + " ghi chú. Hãy xóa bớt ghi chú cũ.");
        }
        return toDto(noteRepository.save(MatchNote.builder()
                .match(match)
                .author(author)
                .timeSeconds(request.timeSeconds())
                .body(request.body().trim())
                .build()));
    }

    /** Changes the text; the moment stays. */
    @Transactional
    public Note update(Long matchId, Long noteId, String email, UpdateNote request) {
        requireViewable(matchId, email);
        MatchNote note = ownNote(matchId, noteId, email);
        note.setBody(request.body().trim());
        return toDto(note);
    }

    /** Authors can always delete their notes, also after losing access to the match. */
    @Transactional
    public void delete(Long matchId, Long noteId, String email) {
        noteRepository.delete(ownNote(matchId, noteId, email));
    }

    /** Turns the link on and returns its token; the same one when it is already on. */
    @Transactional
    public MyNotes share(Long matchId, String email) {
        Match match = requireViewable(matchId, email);
        User author = user(email);
        MatchNoteShare share = shareRepository.findByMatchIdAndAuthorId(matchId, author.getId())
                .orElseGet(() -> shareRepository.save(MatchNoteShare.builder()
                        .match(match).author(author).token(newToken()).build()));
        return new MyNotes(notes(matchId, author.getId()), share.getToken());
    }

    @Transactional
    public void unshare(Long matchId, String email) {
        shareRepository.findByMatchIdAndAuthorId(matchId, user(email).getId()).ifPresent(shareRepository::delete);
    }

    /** The read-only view of a link. It works only as long as the author can still watch the match. */
    @Transactional(readOnly = true)
    public SharedNotes getShared(String token) {
        MatchNoteShare share = shareRepository.findByToken(token).orElseThrow(MatchNoteService::linkNotFound);
        User author = share.getAuthor();
        Long matchId = share.getMatch().getId();
        try {
            Match match = requireViewable(matchId, author.getEmail());
            VideoResponse video = videoService.getVideoByMatchId(matchId, author.getEmail());
            boolean youtube = video.getYoutubeVideoId() != null;
            return new SharedNotes(author.getFullName(), match.getTitle(), match.getPlayerAName(), match.getPlayerBName(),
                    match.getMatchDate(), video.getYoutubeVideoId(), youtube ? null : video.getVideoUrl(),
                    notes(matchId, author.getId()));
        } catch (ApiException e) {
            // Deleted, unpublished or without a video: to the visitor the link simply no longer works.
            throw linkNotFound();
        }
    }

    /** Notes open to anyone with the link, newest link first: what the admin checks. */
    @Transactional(readOnly = true)
    public PagedResponse<AdminSharedNotesResponse> listSharedForAdmin(int page, int size) {
        return PagedResponse.of(
                shareRepository.findByMatchDeletedAtIsNull(Paging.of(page, size, Paging.MAX_SIZE, Sort.by(Sort.Direction.DESC, "createdAt"))),
                s -> new AdminSharedNotesResponse(s.getId(), s.getMatch().getId(), s.getMatch().getPlayerAName(),
                        s.getMatch().getPlayerBName(), s.getAuthor().getEmail(), s.getAuthor().getFullName(), s.getToken(),
                        s.getCreatedAt()));
    }

    /** Turns off any user's link and returns the id of its match; the notes stay with their author. */
    @Transactional
    public Long revokeShareForAdmin(Long id) {
        MatchNoteShare share = shareRepository.findById(id).orElseThrow(MatchNoteService::linkNotFound);
        shareRepository.delete(share);
        return share.getMatch().getId();
    }

    private Match requireViewable(Long matchId, String email) {
        Match match = matchAccess.findActive(matchId);
        if (!"PUBLISHED".equals(match.getStatus())) {
            matchAccess.requireOwnerOrAdmin(match, email);
        }
        return match;
    }

    private MatchNote ownNote(Long matchId, Long noteId, String email) {
        return noteRepository.findByIdAndMatchIdAndAuthorId(noteId, matchId, user(email).getId())
                .orElseThrow(() -> ApiException.notFound("ERR_NOTE_NOT_FOUND", "Không tìm thấy ghi chú"));
    }

    private List<Note> notes(Long matchId, Long authorId) {
        return noteRepository.findByMatchIdAndAuthorIdOrderByTimeSecondsAscIdAsc(matchId, authorId).stream()
                .map(MatchNoteService::toDto)
                .toList();
    }

    private static Note toDto(MatchNote n) {
        return new Note(n.getId(), n.getTimeSeconds(), n.getBody(), n.getCreatedAt());
    }

    private User user(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> ApiException.notFound(ErrorCodes.USER_NOT_FOUND, "Người dùng không tồn tại"));
    }

    private static ApiException linkNotFound() {
        return ApiException.notFound("ERR_NOTES_LINK_NOT_FOUND", "Link ghi chú không tồn tại hoặc đã bị tắt");
    }

    private static String newToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
