package com.badminton.dto.admin;

import java.util.List;

/** A role in the admin console. editable is false for ROLE_ADMIN, which always has every permission. */
public record RoleResponse(String code, String name, String description, boolean builtIn, boolean editable,
                           List<String> permissions, long userCount) {
}
