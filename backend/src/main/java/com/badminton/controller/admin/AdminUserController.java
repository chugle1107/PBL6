package com.badminton.controller.admin;

import com.badminton.dto.admin.AdminUserOverviewResponse;
import com.badminton.service.admin.AdminAuditService;
import com.badminton.service.admin.AdminUserOverviewService;
import com.badminton.dto.admin.PagedUserResponse;
import com.badminton.dto.admin.UpdateUserRoleRequest;
import com.badminton.dto.admin.UpdateUserStatusRequest;
import com.badminton.dto.auth.UserResponse;
import com.badminton.service.user.UserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping({"/api/admin/users", "/api/v1/admin/users"})
@RequiredArgsConstructor
public class AdminUserController {

    private final UserService userService;
    private final AdminUserOverviewService overviewService;
    private final AdminAuditService audit;

    @PreAuthorize("hasAuthority('ADMIN_USER_VIEW')")

    @GetMapping
    public ResponseEntity<PagedUserResponse> getAllUsers(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String sort,
            @RequestParam(defaultValue = "desc") String dir,
            @RequestParam(defaultValue = "false") boolean hideTest,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        PagedUserResponse response = userService.getAllUsersForAdmin(search, status, sort, dir, hideTest,
                page, Math.min(Math.max(size, 1), 1000));
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_USER_VIEW')")

    @GetMapping("/{id}")
    public ResponseEntity<UserResponse> getUserById(@PathVariable Long id) {
        UserResponse response = userService.getUserByIdForAdmin(id);
        return ResponseEntity.ok(response);
    }

    /** The account drawer: what they made, how their analyses went and what admins did to the account. */
    @PreAuthorize("hasAuthority('ADMIN_USER_VIEW')")
    @GetMapping("/{id}/overview")
    public ResponseEntity<AdminUserOverviewResponse> getUserOverview(@PathVariable Long id) {
        return ResponseEntity.ok(overviewService.overview(id));
    }

    @PreAuthorize("hasAuthority('ADMIN_USER_LOCK')")

    @PutMapping("/{id}/status")
    public ResponseEntity<UserResponse> updateUserStatus(
            @PathVariable Long id,
            @Valid @RequestBody UpdateUserStatusRequest request,
            Authentication authentication
    ) {
        String adminEmail = authentication != null ? authentication.getName() : "";
        UserResponse response = userService.updateUserStatusForAdmin(id, request.getStatus(), adminEmail);
        audit.record(adminEmail, "LOCKED".equals(response.getStatus()) ? "USER_LOCK" : "USER_UNLOCK",
                AdminAuditService.USER, id, response.getEmail(), request.getReason());
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('ADMIN_ROLE_MANAGE')")
    @PutMapping("/{id}/role")
    public ResponseEntity<UserResponse> updateUserRole(
            @PathVariable Long id,
            @Valid @RequestBody UpdateUserRoleRequest request,
            Authentication authentication
    ) {
        String adminEmail = authentication != null ? authentication.getName() : "";
        UserService.RoleChange change = userService.changeUserRoleForAdmin(id, request.role(), adminEmail);
        UserResponse user = change.user();
        if (!change.previousRoleName().equals(user.getRoleName())) {
            audit.record(adminEmail, "USER_ROLE_CHANGE", AdminAuditService.USER, id, user.getEmail(),
                    change.previousRoleName() + " → " + user.getRoleName());
        }
        return ResponseEntity.ok(user);
    }
}

