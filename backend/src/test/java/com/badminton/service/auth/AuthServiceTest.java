package com.badminton.service.auth;

import com.badminton.common.dto.ErrorType;
import com.badminton.common.exception.ApiException;
import com.badminton.config.JwtTokenProvider;
import com.badminton.dto.auth.ChangePasswordRequest;
import com.badminton.dto.auth.RegisterRequest;
import com.badminton.dto.auth.UserResponse;
import com.badminton.entity.user.User;
import com.badminton.repository.auth.RefreshTokenRepository;
import com.badminton.repository.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import com.badminton.service.user.RoleService;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private RoleService roleService;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private JwtTokenProvider jwtTokenProvider;

    @InjectMocks
    private AuthService authService;

    private RegisterRequest validRequest;

    @BeforeEach
    void setUp() {
        validRequest = RegisterRequest.builder()
                .email("player@badminton.vn")
                .password("rawPassword123")
                .fullName("Nguyễn Tiến Minh")
                .badmintonLevel("PRO")
                .gender("MALE")
                .build();
    }

    @Test
    @DisplayName("Đăng ký thành công: Mật khẩu được mã hóa, User được lưu với vai trò ROLE_USER")
    void register_Success() {
        // Given
        when(userRepository.existsByEmail("player@badminton.vn")).thenReturn(false);
        when(passwordEncoder.encode("rawPassword123")).thenReturn("hashed_password_xyz");
        
        User savedUser = User.builder()
                .id(10L)
                .email("player@badminton.vn")
                .passwordHash("hashed_password_xyz")
                .fullName("Nguyễn Tiến Minh")
                .role("ROLE_USER")
                .status("ACTIVE")
                .badmintonLevel("PRO")
                .gender("MALE")
                .build();
        when(userRepository.save(any(User.class))).thenReturn(savedUser);

        // When
        UserResponse response = authService.register(validRequest);

        // Then
        assertNotNull(response);
        assertEquals(10L, response.getId());
        assertEquals("player@badminton.vn", response.getEmail());
        assertEquals("ROLE_USER", response.getRole());
        assertEquals("ACTIVE", response.getStatus());
        assertEquals("PRO", response.getBadmintonLevel());

        verify(passwordEncoder, times(1)).encode("rawPassword123");
        verify(userRepository, times(1)).save(any(User.class));
    }

    private User signedIn() {
        User user = User.builder().id(10L).email("player@badminton.vn").passwordHash("old_hash").role("ROLE_USER").build();
        when(userRepository.findByEmail("player@badminton.vn")).thenReturn(Optional.of(user));
        lenient().when(passwordEncoder.matches("oldPassword", "old_hash")).thenReturn(true);
        return user;
    }

    @Test
    @DisplayName("Đổi mật khẩu: lưu mật khẩu mới, đóng các phiên khác, trả token mới")
    void changePassword_Success() {
        User user = signedIn();
        when(passwordEncoder.encode("newPassword")).thenReturn("new_hash");
        when(jwtTokenProvider.generateRefreshToken()).thenReturn("new_refresh");

        var response = authService.changePassword("player@badminton.vn", new ChangePasswordRequest("oldPassword", "newPassword"));

        assertEquals("new_hash", user.getPasswordHash());
        assertEquals("new_refresh", response.getRefreshToken());
        verify(refreshTokenRepository).revokeAllByUserId(10L);
    }

    @Test
    @DisplayName("Đổi mật khẩu: sai mật khẩu hiện tại trả 400 (không phải 401) và không đổi gì")
    void changePassword_WrongCurrent() {
        User user = signedIn();

        ApiException e = assertThrows(ApiException.class, () ->
                authService.changePassword("player@badminton.vn", new ChangePasswordRequest("guess", "newPassword")));

        assertEquals(HttpStatus.BAD_REQUEST, e.getStatus());
        assertEquals("old_hash", user.getPasswordHash());
        verify(refreshTokenRepository, never()).revokeAllByUserId(any());
    }

    @Test
    @DisplayName("Đăng ký thất bại: Trùng email ném ra ApiException với HTTP 409 Conflict")
    void register_DuplicateEmail_ThrowsConflictException() {
        // Given
        when(userRepository.existsByEmail("player@badminton.vn")).thenReturn(true);

        // When & Then
        ApiException exception = assertThrows(ApiException.class, () -> authService.register(validRequest));

        assertEquals(HttpStatus.CONFLICT, exception.getStatus());
        assertEquals(ErrorType.VALIDATION, exception.getErrorType());
        assertEquals("ERR_EMAIL_ALREADY_EXISTS", exception.getCode());

        // Đảm bảo không mã hóa mật khẩu hoặc lưu DB khi email đã trùng
        verify(passwordEncoder, never()).encode(anyString());
        verify(userRepository, never()).save(any(User.class));
    }
}

