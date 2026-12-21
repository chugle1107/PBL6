package com.badminton.dto.admin;

import com.badminton.entity.admin.AdminAuditLog;

import java.time.OffsetDateTime;

/** One line of the admin log. */
public record AdminAuditEntryResponse(
        Long id,
        String adminEmail,
        String action,
        String targetType,
        Long targetId,
        String targetLabel,
        String detail,
        OffsetDateTime createdAt
) {
    public static AdminAuditEntryResponse of(AdminAuditLog log) {
        return new AdminAuditEntryResponse(log.getId(), log.getAdminEmail(), log.getAction(), log.getTargetType(),
                log.getTargetId(), log.getTargetLabel(), log.getDetail(), log.getCreatedAt());
    }
}
