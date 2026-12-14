package com.badminton.dto.auth;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GoogleLoginRequest {

    /** ID token (JWT) do Google Identity Services trả về ở frontend. */
    @NotBlank(message = "Thiếu Google ID token")
    private String idToken;
}
