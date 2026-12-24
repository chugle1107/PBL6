package com.badminton.controller.admin;

import com.badminton.dto.admin.PagedAnalysisResponse;
import com.badminton.dto.analysis.AnalysisDispatchResponse;
import com.badminton.dto.analysis.AnalysisStatusResponse;
import com.badminton.service.admin.AdminAnalysisService;
import com.badminton.service.admin.AdminAuditService;
import com.badminton.service.analysis.AnalysisService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import static com.badminton.service.admin.AdminAuditService.ANALYSIS;

@RestController
@RequestMapping({"/api/admin/ai-analyses", "/api/v1/admin/ai-analyses"})
@RequiredArgsConstructor
public class AdminAiAnalysisController {

    private final AdminAnalysisService adminAnalysisService;
    private final AnalysisService analysisService;
    private final AdminAuditService audit;

    @PreAuthorize("hasAuthority('ADMIN_AI_VIEW')")

    @GetMapping
    public ResponseEntity<PagedAnalysisResponse> getAllAnalyses(
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "false") boolean currentOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        PagedAnalysisResponse response = adminAnalysisService.getAllAnalyses(status, currentOnly, page, size);
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_AI_MANAGE')")

    @PostMapping("/{id}/retry")
    public ResponseEntity<AnalysisDispatchResponse> retryAnalysis(@PathVariable Long id, Authentication auth) {
        AnalysisDispatchResponse response = analysisService.retryAnalysisForAdmin(id);
        audit.record(auth.getName(), "ANALYSIS_RETRY", ANALYSIS, id, null, "Phiên mới #" + response.getAnalysisId());
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_AI_MANAGE')")

    @PostMapping("/{id}/cancel")
    public ResponseEntity<AnalysisStatusResponse> cancelAnalysis(@PathVariable Long id, Authentication auth) {
        AnalysisStatusResponse response = analysisService.cancelAnalysisForAdmin(id);
        audit.record(auth.getName(), "ANALYSIS_CANCEL", ANALYSIS, id, null, null);
        return ResponseEntity.ok(response);
    }
}
