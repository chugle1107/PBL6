package com.badminton.service.user;

import com.badminton.common.exception.ApiException;
import com.badminton.common.security.Permission;
import com.badminton.dto.admin.PermissionResponse;
import com.badminton.dto.admin.RoleRequest;
import com.badminton.dto.admin.RoleResponse;
import com.badminton.entity.user.Role;
import com.badminton.repository.user.RoleRepository;
import com.badminton.repository.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * Roles and what they allow. The JWT filter asks {@link #permissionsOf} on every request, so the answer is kept
 * in memory and dropped whenever a role is saved: a change takes effect on the user's next request.
 */
@Service
@RequiredArgsConstructor
public class RoleService {

    private static final Set<String> ALL = Arrays.stream(Permission.values()).map(Enum::name).collect(Collectors.toUnmodifiableSet());

    private final RoleRepository roleRepository;
    private final UserRepository userRepository;
    private final Map<String, Set<String>> cache = new ConcurrentHashMap<>();

    /** The built-in roles exist even where Flyway does not run (the H2 tests). */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void ensureBuiltIns() {
        if (!roleRepository.existsById(Role.USER)) {
            roleRepository.save(Role.builder().code(Role.USER).name("Người dùng").builtIn(true)
                    .description("Tài khoản đăng ký mới. Dùng được mọi tính năng của trang, không vào được trang quản trị.")
                    .permissions(Permission.userDefaults().stream().map(Enum::name).collect(Collectors.toSet())).build());
        }
        if (!roleRepository.existsById(Role.ADMIN)) {
            roleRepository.save(Role.builder().code(Role.ADMIN).name("Quản trị viên").builtIn(true)
                    .description("Có mọi quyền. Không sửa được để luôn còn người quản lý hệ thống.").build());
        }
        cache.clear();
    }

    /** What a role allows; an unknown role allows nothing. */
    public Set<String> permissionsOf(String roleCode) {
        if (roleCode == null) return Set.of();
        if (Role.ADMIN.equals(roleCode)) return ALL;
        return cache.computeIfAbsent(roleCode, code -> roleRepository.findById(code)
                .map(r -> Set.copyOf(r.getPermissions()))
                .orElse(Set.of()));
    }

    public boolean allows(String roleCode, Permission permission) {
        return permissionsOf(roleCode).contains(permission.name());
    }

    /** Whether the account with this email may do it; false for a guest or an unknown email. */
    public boolean userMay(String email, Permission permission) {
        return email != null && userRepository.findByEmail(email).map(u -> allows(u.getRole(), permission)).orElse(false);
    }

    public String nameOf(String roleCode) {
        return roleRepository.findById(roleCode).map(Role::getName).orElse(roleCode);
    }

    public List<PermissionResponse> catalog() {
        return Arrays.stream(Permission.values())
                .map(p -> new PermissionResponse(p.name(), p.group().name(), p.label(), p.description(),
                        p.requires() == null ? null : p.requires().name()))
                .toList();
    }

    /** Built-in roles first, then the others by name. */
    @Transactional(readOnly = true)
    public List<RoleResponse> list() {
        Map<String, Long> counts = new HashMap<>();
        for (Object[] row : userRepository.countPerRole()) counts.put((String) row[0], (Long) row[1]);
        return roleRepository.findAll().stream()
                .sorted(Comparator.comparing((Role r) -> !r.isBuiltIn())
                        .thenComparing(r -> Role.USER.equals(r.getCode()) ? 1 : 0)
                        .thenComparing(Role::getName, String.CASE_INSENSITIVE_ORDER))
                .map(r -> toResponse(r, counts.getOrDefault(r.getCode(), 0L)))
                .toList();
    }

    @Transactional
    public RoleResponse create(RoleRequest request) {
        String name = request.name().trim();
        if (roleRepository.existsByNameIgnoreCase(name)) {
            throw ApiException.conflict("ERR_ROLE_NAME_TAKEN", "Đã có vai trò tên \"" + name + "\".");
        }
        Role role = Role.builder().code(newCode(name)).name(name).description(blankToNull(request.description()))
                .permissions(names(request.permissions())).build();
        Role saved = roleRepository.save(role);
        cache.clear();
        return toResponse(saved, 0);
    }

    @Transactional
    public RoleResponse update(String code, RoleRequest request) {
        Role role = find(code);
        if (Role.ADMIN.equals(code)) {
            throw ApiException.badRequest("ERR_ROLE_LOCKED", "Vai trò Quản trị viên luôn có mọi quyền và không sửa được.");
        }
        String name = request.name().trim();
        if (roleRepository.existsByNameIgnoreCaseAndCodeNot(name, code)) {
            throw ApiException.conflict("ERR_ROLE_NAME_TAKEN", "Đã có vai trò tên \"" + name + "\".");
        }
        role.setName(name);
        role.setDescription(blankToNull(request.description()));
        role.getPermissions().clear();
        role.getPermissions().addAll(names(request.permissions()));
        Role saved = roleRepository.save(role);
        cache.clear();
        return toResponse(saved, userRepository.countByRole(code));
    }

    /** Only a custom role nobody holds; the name is returned for the admin log. */
    @Transactional
    public String delete(String code) {
        Role role = find(code);
        if (role.isBuiltIn()) {
            throw ApiException.badRequest("ERR_ROLE_BUILT_IN", "Không xóa được vai trò có sẵn của hệ thống.");
        }
        long holders = userRepository.countByRole(code);
        if (holders > 0) {
            throw ApiException.conflict("ERR_ROLE_IN_USE",
                    "Còn " + holders + " tài khoản mang vai trò này. Đổi vai trò của họ trước khi xóa.");
        }
        roleRepository.delete(role);
        cache.clear();
        return role.getName();
    }

    public Role find(String code) {
        return roleRepository.findById(code)
                .orElseThrow(() -> ApiException.notFound("ERR_ROLE_NOT_FOUND", "Không tìm thấy vai trò " + code + "."));
    }

    private RoleResponse toResponse(Role role, long userCount) {
        boolean admin = Role.ADMIN.equals(role.getCode());
        List<String> permissions = Arrays.stream(Permission.values()).map(Enum::name)
                .filter(p -> admin || role.getPermissions().contains(p)).toList();
        return new RoleResponse(role.getCode(), role.getName(), role.getDescription(), role.isBuiltIn(), !admin,
                permissions, userCount);
    }

    private static Set<String> names(List<String> requested) {
        return Permission.withRequirements(requested).stream().map(Enum::name).collect(Collectors.toSet());
    }

    /** ROLE_ plus the name without accents, e.g. "Kiểm duyệt viên" becomes ROLE_KIEM_DUYET_VIEN. */
    private String newCode(String name) {
        String ascii = Normalizer.normalize(name.replace('đ', 'd').replace('Đ', 'D'), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]+", "_")
                .replaceAll("^_|_$", "");
        String base = "ROLE_" + (ascii.isEmpty() ? "CUSTOM" : ascii);
        base = base.substring(0, Math.min(base.length(), 44));
        String code = base;
        for (int i = 2; roleRepository.existsById(code); i++) code = base + "_" + i;
        return code;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
