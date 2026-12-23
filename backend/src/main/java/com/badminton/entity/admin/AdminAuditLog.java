package com.badminton.entity.admin;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.OffsetDateTime;

/** One thing an admin did, kept so the team can see who published, locked or deleted what, and why. */
@Entity
@Table(name = "admin_audit_log")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AdminAuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "admin_email", nullable = false, length = 255)
    private String adminEmail;

    /** MATCH_PUBLISH, MATCH_UNPUBLISH, MATCH_DELETE, MATCH_RESTORE, USER_LOCK, USER_UNLOCK, ANALYSIS_RETRY, ANALYSIS_CANCEL, SHARE_REVOKE, NOTE_SHARE_REVOKE, HIGHLIGHT_DELETE */
    @Column(nullable = false, length = 40)
    private String action;

    /** MATCH, USER, ANALYSIS, REPORT, HIGHLIGHT */
    @Column(name = "target_type", nullable = false, length = 20)
    private String targetType;

    @Column(name = "target_id")
    private Long targetId;

    @Column(name = "target_label", length = 300)
    private String targetLabel;

    @Column(columnDefinition = "TEXT")
    private String detail;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;
}
