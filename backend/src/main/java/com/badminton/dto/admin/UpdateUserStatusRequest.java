package com.badminton.dto.admin;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateUserStatusRequest {

    @NotBlank(message = "Trạng thái tài khoản không được để trống")
    private String status;

    /** Why the account is locked or unlocked; kept in the admin log, never shown to the user. */
    @Size(max = 500, message = "Lý do tối đa 500 ký tự")
    private String reason;
}

