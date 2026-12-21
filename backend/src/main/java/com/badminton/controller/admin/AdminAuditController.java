package com.badminton.controller.admin;

import com.badminton.dto.admin.AdminAuditEntryResponse;
import com.badminton.dto.admin.PagedResponse;
import com.badminton.service.admin.AdminAuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** What admins did, newest first; targetType narrows it to matches, accounts, analyses or shared content. */
@RestController
@RequestMapping({"/api/admin/audit-log", "/api/v1/admin/audit-log"})
@RequiredArgsConstructor
public class AdminAuditController {

    private final AdminAuditService auditService;

    @PreAuthorize("hasAuthority('ADMIN_AUDIT_VIEW')")

    @GetMapping
    public ResponseEntity<PagedResponse<AdminAuditEntryResponse>> list(
            @RequestParam(required = false) String targetType,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(auditService.list(targetType, page, size));
    }
}
