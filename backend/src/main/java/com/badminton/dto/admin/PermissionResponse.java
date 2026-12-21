package com.badminton.dto.admin;

/** One switch of the permission list: group USER or ADMIN; requires is the permission it turns on with it. */
public record PermissionResponse(String code, String group, String label, String description, String requires) {
}
