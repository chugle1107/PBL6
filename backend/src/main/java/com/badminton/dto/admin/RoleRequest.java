package com.badminton.dto.admin;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Creating or saving a role. Permissions are names from the catalog; what they require is added. */
public record RoleRequest(
        @NotBlank(message = "Tên vai trò không được để trống") @Size(max = 80, message = "Tên vai trò tối đa 80 ký tự") String name,
        @Size(max = 300, message = "Mô tả tối đa 300 ký tự") String description,
        @NotNull List<String> permissions) {
}
