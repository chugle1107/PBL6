package com.badminton.dto.auth;

import jakarta.validation.constraints.NotBlank;

public record ResendVerificationRequest(@NotBlank(message = "Email không được để trống") String email) {
}
