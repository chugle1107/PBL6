package com.badminton.dto.auth;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UserResponse {

    private Long id;
    private String email;
    private String role;
    /** The role's display name, e.g. "Kiểm duyệt viên". */
    private String roleName;
    /** What the role allows (Permission names); the frontend shows only what the user may use. */
    private List<String> permissions;
    private String fullName;
    private String avatarUrl;
    private Integer age;
    private String gender;
    private String badmintonLevel;
    private String status;
    private OffsetDateTime createdAt;
}

