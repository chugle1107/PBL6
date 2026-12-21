package com.badminton.controller.admin;

import com.badminton.common.dto.MessageResponse;
import com.badminton.dto.admin.AdminMatchActivityResponse;
import com.badminton.dto.match.MatchResponse;
import com.badminton.dto.match.PagedMatchResponse;
import com.badminton.service.admin.AdminAnalysisService;
import com.badminton.service.admin.AdminAuditService;
import com.badminton.service.match.MatchService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import static com.badminton.service.admin.AdminAuditService.MATCH;

@RestController
@RequestMapping({"/api/admin/matches", "/api/v1/admin/matches"})
@RequiredArgsConstructor
public class AdminMatchController {

    private final MatchService matchService;
    private final AdminAnalysisService adminAnalysisService;
    private final AdminAuditService audit;

    @PreAuthorize("hasAuthority('ADMIN_MATCH_VIEW')")

    @GetMapping
    public ResponseEntity<PagedMatchResponse> getAllMatches(
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "false") boolean includeDeleted,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String dir,
            @RequestParam(defaultValue = "false") boolean hideTest,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        PagedMatchResponse response = matchService.getAllMatchesForAdmin(status, includeDeleted, search, sort, dir, hideTest,
                page, Math.min(Math.max(size, 1), 1000));
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_MATCH_VIEW')")

    @GetMapping("/{id}")
    public ResponseEntity<MatchResponse> getMatchById(@PathVariable Long id) {
        MatchResponse response = matchService.getMatchByIdForAdmin(id);
        return ResponseEntity.ok(response);
    }

    /** The match drawer: its analyses and what admins did to it. */
    @PreAuthorize("hasAuthority('ADMIN_MATCH_VIEW')")
    @GetMapping("/{id}/activity")
    public ResponseEntity<AdminMatchActivityResponse> getMatchActivity(@PathVariable Long id) {
        return ResponseEntity.ok(adminAnalysisService.activityOf(id));
    }

    @PreAuthorize("hasAuthority('ADMIN_MATCH_DELETE')")

    @DeleteMapping("/{id}")
    public ResponseEntity<MessageResponse> deleteMatch(@PathVariable Long id, Authentication auth) {
        MessageResponse response = matchService.adminDeleteMatch(id);
        audit.record(auth.getName(), "MATCH_DELETE", MATCH, id, null, null);
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_MATCH_DELETE')")

    @PostMapping("/{id}/restore")
    public ResponseEntity<MatchResponse> restoreMatch(@PathVariable Long id, Authentication auth) {
        MatchResponse response = matchService.restoreMatch(id);
        audit.record(auth.getName(), "MATCH_RESTORE", MATCH, id, null, null);
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_MATCH_PUBLISH')")

    @PostMapping("/{id}/publish")
    public ResponseEntity<MatchResponse> publishMatch(@PathVariable Long id, Authentication auth) {
        MatchResponse response = matchService.publishMatch(id);
        audit.record(auth.getName(), "MATCH_PUBLISH", MATCH, id, null, null);
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_MATCH_PUBLISH')")

    @PostMapping("/{id}/unpublish")
    public ResponseEntity<MatchResponse> unpublishMatch(@PathVariable Long id, Authentication auth) {
        MatchResponse response = matchService.unpublishMatch(id);
        audit.record(auth.getName(), "MATCH_UNPUBLISH", MATCH, id, null, null);
        return ResponseEntity.ok(response);
    }
}
