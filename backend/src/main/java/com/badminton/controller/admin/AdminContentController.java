package com.badminton.controller.admin;

import com.badminton.common.dto.MessageResponse;
import com.badminton.dto.admin.AdminHighlightResponse;
import com.badminton.dto.admin.AdminSharedNotesResponse;
import com.badminton.dto.admin.AdminSharedReportResponse;
import com.badminton.dto.admin.PagedResponse;
import com.badminton.service.admin.AdminAuditService;
import com.badminton.service.highlight.HighlightReelService;
import com.badminton.service.match.MatchNoteService;
import com.badminton.service.scouting.ScoutingService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** What users make and share beyond matches: scouting and note share links, and highlight reels. */
@RestController
@RequestMapping({"/api/admin/content", "/api/v1/admin/content"})
@RequiredArgsConstructor
public class AdminContentController {

    private final ScoutingService scoutingService;
    private final HighlightReelService highlightReelService;
    private final MatchNoteService matchNoteService;
    private final AdminAuditService audit;

    @PreAuthorize("hasAuthority('ADMIN_CONTENT_VIEW')")

    @GetMapping("/shared-reports")
    public ResponseEntity<PagedResponse<AdminSharedReportResponse>> sharedReports(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(scoutingService.listSharedForAdmin(page, Math.min(size, 200)));
    }

    @PreAuthorize("hasAuthority('ADMIN_CONTENT_MANAGE')")

    @PostMapping("/shared-reports/{id}/revoke")
    public ResponseEntity<MessageResponse> revokeShare(@PathVariable Long id, Authentication auth) {
        scoutingService.revokeShareForAdmin(id);
        audit.record(auth.getName(), "SHARE_REVOKE", AdminAuditService.REPORT, id, null, null);
        return ResponseEntity.ok(new MessageResponse("Đã tắt link chia sẻ"));
    }

    @PreAuthorize("hasAuthority('ADMIN_CONTENT_VIEW')")

    @GetMapping("/shared-notes")
    public ResponseEntity<PagedResponse<AdminSharedNotesResponse>> sharedNotes(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(matchNoteService.listSharedForAdmin(page, size));
    }

    @PreAuthorize("hasAuthority('ADMIN_CONTENT_MANAGE')")

    @PostMapping("/shared-notes/{id}/revoke")
    public ResponseEntity<MessageResponse> revokeNotesShare(@PathVariable Long id, Authentication auth) {
        Long matchId = matchNoteService.revokeShareForAdmin(id);
        audit.record(auth.getName(), "NOTE_SHARE_REVOKE", AdminAuditService.MATCH, matchId, null, null);
        return ResponseEntity.ok(new MessageResponse("Đã tắt link ghi chú"));
    }

    @PreAuthorize("hasAuthority('ADMIN_CONTENT_VIEW')")

    @GetMapping("/highlights")
    public ResponseEntity<PagedResponse<AdminHighlightResponse>> highlights(
            @RequestParam(defaultValue = "ALL") String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(highlightReelService.listForAdmin(status, page, Math.min(size, 200)));
    }

    @PreAuthorize("hasAuthority('ADMIN_CONTENT_MANAGE')")

    @DeleteMapping("/highlights/{id}")
    public ResponseEntity<MessageResponse> deleteHighlight(@PathVariable Long id, Authentication auth) {
        String label = audit.label(AdminAuditService.HIGHLIGHT, id); // gone once deleted
        highlightReelService.deleteForAdmin(id);
        audit.record(auth.getName(), "HIGHLIGHT_DELETE", AdminAuditService.HIGHLIGHT, id, label, null);
        return ResponseEntity.ok(new MessageResponse("Đã xóa video highlight"));
    }
}
