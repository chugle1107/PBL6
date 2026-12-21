package com.badminton.dto.admin;

import jakarta.validation.constraints.NotBlank;

public record UpdateUserRoleRequest(@NotBlank(message = "Chưa chọn vai trò") String role) {
}
