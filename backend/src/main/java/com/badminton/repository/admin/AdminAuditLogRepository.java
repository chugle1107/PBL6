package com.badminton.repository.admin;

import com.badminton.entity.admin.AdminAuditLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface AdminAuditLogRepository extends JpaRepository<AdminAuditLog, Long> {

    Page<AdminAuditLog> findAllByOrderByCreatedAtDescIdDesc(Pageable pageable);

    Page<AdminAuditLog> findByTargetTypeOrderByCreatedAtDescIdDesc(String targetType, Pageable pageable);

    /** The history of one match or one account, newest first. */
    List<AdminAuditLog> findTop20ByTargetTypeAndTargetIdOrderByCreatedAtDescIdDesc(String targetType, Long targetId);
}
