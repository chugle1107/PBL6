package com.badminton.controller.match;

import com.badminton.dto.match.MatchNoteDtos.CreateNote;
import com.badminton.dto.match.MatchNoteDtos.MyNotes;
import com.badminton.dto.match.MatchNoteDtos.Note;
import com.badminton.dto.match.MatchNoteDtos.SharedNotes;
import com.badminton.service.match.MatchNoteService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** The signed-in user's own notes on a match; the shared view by token is open to anyone with the link. */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class MatchNoteController {

    private final MatchNoteService matchNoteService;

    @GetMapping("/matches/{matchId}/notes")
    public ResponseEntity<MyNotes> list(@PathVariable Long matchId, @AuthenticationPrincipal String email) {
        return ResponseEntity.ok(matchNoteService.list(matchId, email));
    }

    @PostMapping("/matches/{matchId}/notes")
    public ResponseEntity<Note> create(
            @PathVariable Long matchId,
            @AuthenticationPrincipal String email,
            @Valid @RequestBody CreateNote request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(matchNoteService.create(matchId, email, request));
    }

    @DeleteMapping("/matches/{matchId}/notes/{noteId}")
    public ResponseEntity<Void> delete(
            @PathVariable Long matchId,
            @PathVariable Long noteId,
            @AuthenticationPrincipal String email
    ) {
        matchNoteService.delete(matchId, noteId, email);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/matches/{matchId}/notes/share")
    public ResponseEntity<MyNotes> share(@PathVariable Long matchId, @AuthenticationPrincipal String email) {
        return ResponseEntity.ok(matchNoteService.share(matchId, email));
    }

    @DeleteMapping("/matches/{matchId}/notes/share")
    public ResponseEntity<Void> unshare(@PathVariable Long matchId, @AuthenticationPrincipal String email) {
        matchNoteService.unshare(matchId, email);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/shared-notes/{token}")
    public ResponseEntity<SharedNotes> shared(@PathVariable String token) {
        return ResponseEntity.ok(matchNoteService.getShared(token));
    }
}
