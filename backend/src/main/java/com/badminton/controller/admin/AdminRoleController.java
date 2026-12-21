package com.badminton.controller.admin;

import com.badminton.common.security.Permission;
import com.badminton.dto.admin.PermissionResponse;
import com.badminton.dto.admin.RoleRequest;
import com.badminton.dto.admin.RoleResponse;
import com.badminton.service.admin.AdminAuditService;
import com.badminton.service.user.RoleService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Roles and their permission switches. Every change is written to the admin log. */
@RestController
@RequestMapping({"/api/admin/roles", "/api/v1/admin/roles"})
@RequiredArgsConstructor
public class AdminRoleController {

    private final RoleService roleService;
    private final AdminAuditService audit;

    @PreAuthorize("hasAuthority('ADMIN_ROLE_MANAGE')")
    @GetMapping
    public List<RoleResponse> list() {
        return roleService.list();
    }

    /** Every permission with its group, label and what it requires, in display order. */
    @PreAuthorize("hasAuthority('ADMIN_ROLE_MANAGE')")
    @GetMapping("/permissions")
    public List<PermissionResponse> permissions() {
        return roleService.catalog();
    }

    @PreAuthorize("hasAuthority('ADMIN_ROLE_MANAGE')")
    @PostMapping
    public ResponseEntity<RoleResponse> create(@Valid @RequestBody RoleRequest request, Authentication auth) {
        RoleResponse role = roleService.create(request);
        audit.record(auth.getName(), "ROLE_CREATE", AdminAuditService.ROLE, null, role.name(), summary(role));
        return ResponseEntity.status(HttpStatus.CREATED).body(role);
    }

    @PreAuthorize("hasAuthority('ADMIN_ROLE_MANAGE')")
    @PutMapping("/{code}")
    public RoleResponse update(@PathVariable String code, @Valid @RequestBody RoleRequest request, Authentication auth) {
        RoleResponse role = roleService.update(code, request);
        audit.record(auth.getName(), "ROLE_UPDATE", AdminAuditService.ROLE, null, role.name(), summary(role));
        return role;
    }

    @PreAuthorize("hasAuthority('ADMIN_ROLE_MANAGE')")
    @DeleteMapping("/{code}")
    public ResponseEntity<Void> delete(@PathVariable String code, Authentication auth) {
        String name = roleService.delete(code);
        audit.record(auth.getName(), "ROLE_DELETE", AdminAuditService.ROLE, null, name, null);
        return ResponseEntity.noContent().build();
    }

    private static String summary(RoleResponse role) {
        return role.permissions().size() + " quyền: "
                + String.join(", ", role.permissions().stream().map(p -> Permission.valueOf(p).label()).toList());
    }
}
