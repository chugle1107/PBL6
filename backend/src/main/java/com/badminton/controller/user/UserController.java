package com.badminton.controller.user;

import org.springframework.security.access.prepost.PreAuthorize;
import com.badminton.common.exception.ApiException;
import com.badminton.dto.auth.AuthResponse;
import com.badminton.dto.auth.ChangePasswordRequest;
import com.badminton.dto.auth.UserResponse;
import com.badminton.dto.user.AvatarResponse;
import com.badminton.dto.user.UpdateProfileRequest;
import com.badminton.service.auth.AuthService;
import com.badminton.service.auth.LoginAttemptService;
import com.badminton.service.user.UserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final AuthService authService;
    private final LoginAttemptService loginAttempts;

    @GetMapping("/me")
    public ResponseEntity<UserResponse> getCurrentUserProfile(@AuthenticationPrincipal String email) {
        UserResponse response = userService.getCurrentUserProfile(email);
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('PROFILE_EDIT')")

    @PutMapping("/me")
    public ResponseEntity<UserResponse> updateCurrentUserProfile(
            @AuthenticationPrincipal String email,
            @Valid @RequestBody UpdateProfileRequest request
    ) {
        UserResponse response = userService.updateCurrentUserProfile(email, request);
        return ResponseEntity.ok(response);
    }

    @PreAuthorize("hasAuthority('PROFILE_EDIT')")

    @PostMapping("/me/avatar")
    public ResponseEntity<AvatarResponse> uploadAvatar(
            @AuthenticationPrincipal String email,
            @RequestParam("avatar") MultipartFile avatar
    ) {
        AvatarResponse response = userService.uploadAvatar(email, avatar);
        return ResponseEntity.ok(response);
    }

    /** Wrong guesses count with the failed sign-ins, so a borrowed session cannot be used to guess the password. */
    @PreAuthorize("hasAuthority('PROFILE_EDIT')")

    @PostMapping("/me/password")
    public ResponseEntity<AuthResponse> changePassword(
            @AuthenticationPrincipal String email,
            @Valid @RequestBody ChangePasswordRequest request,
            HttpServletRequest http
    ) {
        String address = http.getRemoteAddr();
        loginAttempts.checkAllowed(email, address);
        try {
            AuthResponse response = authService.changePassword(email, request);
            loginAttempts.recordSuccess(email);
            return ResponseEntity.ok(response);
        } catch (ApiException e) {
            if ("ERR_WRONG_PASSWORD".equals(e.getCode())) {
                loginAttempts.recordFailure(email, address);
            }
            throw e;
        }
    }
}

