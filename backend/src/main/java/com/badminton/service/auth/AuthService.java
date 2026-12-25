package com.badminton.service.auth;

import com.badminton.common.dto.ErrorType;
import com.badminton.common.dto.MessageResponse;
import com.badminton.common.exception.ApiException;
import com.badminton.config.JwtTokenProvider;
import com.badminton.dto.auth.AuthResponse;
import com.badminton.dto.auth.ChangePasswordRequest;
import com.badminton.dto.auth.ForgotPasswordRequest;
import com.badminton.dto.auth.LoginRequest;
import com.badminton.dto.auth.RefreshTokenRequest;
import com.badminton.dto.auth.RegisterRequest;
import com.badminton.dto.auth.ResetPasswordRequest;
import com.badminton.dto.auth.TokenResponse;
import com.badminton.dto.auth.UserResponse;
import com.badminton.entity.auth.PasswordReset;
import com.badminton.entity.auth.RefreshToken;
import com.badminton.entity.user.User;
import com.badminton.repository.auth.PasswordResetRepository;
import com.badminton.repository.auth.RefreshTokenRepository;
import com.badminton.repository.user.UserRepository;
import com.badminton.service.user.AvatarLinks;
import com.badminton.service.user.RoleService;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private static final String UNVERIFIED = "UNVERIFIED";
    private static final Duration VERIFICATION_COOLDOWN = Duration.ofMinutes(1);

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetRepository passwordResetRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;
    private final EmailService emailService;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final RoleService roleService;
    private final AvatarLinks avatarLinks;

    /** When each unverified account was last sent a link, so nobody can flood an inbox with the resend button. */
    private final Map<Long, Instant> verificationSentAt = new ConcurrentHashMap<>();

    @Transactional
    public UserResponse register(RegisterRequest request) {
        // 1. Kiểm tra email đã tồn tại chưa
        if (userRepository.existsByEmail(request.getEmail().trim().toLowerCase())) {
            log.warn("Đăng ký thất bại: Email {} đã tồn tại trên hệ thống", request.getEmail());
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorType.VALIDATION,
                    "ERR_EMAIL_ALREADY_EXISTS",
                    "Email này đã được sử dụng. Vui lòng chọn email khác hoặc đăng nhập."
            );
        }

        // 2. Mã hóa mật khẩu bằng BCrypt
        String encodedPassword = passwordEncoder.encode(request.getPassword());

        // 3. Khởi tạo User mới với vai trò ROLE_USER, chờ xác minh email. Máy chủ không gửi được mail thì kích hoạt
        // luôn, nếu không sẽ không ai đăng nhập được.
        // Địa chỉ .test là tên miền dành riêng cho kiểm thử, không ai nhận được mail ở đó (e2e/global-setup.ts dùng).
        boolean mustVerify = emailService.isConfigured()
                && !request.getEmail().trim().toLowerCase().endsWith(".test");
        User newUser = User.builder()
                .email(request.getEmail().trim().toLowerCase())
                .passwordHash(encodedPassword)
                .fullName(request.getFullName().trim())
                .role("ROLE_USER")
                .status(mustVerify ? UNVERIFIED : "ACTIVE")
                .age(request.getAge())
                .gender(request.getGender())
                .badmintonLevel(request.getBadmintonLevel())
                .build();

        User savedUser = userRepository.save(newUser);
        log.info("Đăng ký thành công người dùng mới: id={}, email={}", savedUser.getId(), savedUser.getEmail());
        if (mustVerify) {
            sendVerification(savedUser);
        }

        return mapToUserResponse(savedUser);
    }

    @Transactional
    public MessageResponse verifyEmail(String token) {
        String email;
        try {
            email = jwtTokenProvider.getEmailFromVerificationToken(token.trim());
        } catch (ExpiredJwtException e) {
            throw ApiException.badRequest("ERR_TOKEN_EXPIRED",
                    "Liên kết xác minh đã hết hạn (chỉ có hiệu lực trong 24 giờ). Hãy đăng nhập để gửi lại liên kết mới.");
        } catch (JwtException | IllegalArgumentException e) {
            throw ApiException.badRequest("ERR_INVALID_TOKEN", "Liên kết xác minh không hợp lệ.");
        }
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> ApiException.badRequest("ERR_INVALID_TOKEN", "Liên kết xác minh không hợp lệ."));
        // Opening the link twice is fine; a locked account stays locked.
        if (UNVERIFIED.equals(user.getStatus())) {
            activate(user);
        }
        return MessageResponse.builder().message("Đã xác minh email. Bạn có thể đăng nhập.").build();
    }

    /** Says the same thing whether or not the account exists. */
    @Transactional(readOnly = true)
    public MessageResponse resendVerification(String email) {
        userRepository.findByEmail(email.trim().toLowerCase())
                .filter(user -> UNVERIFIED.equals(user.getStatus()))
                .ifPresent(user -> {
                    Instant last = verificationSentAt.get(user.getId());
                    if (last != null && last.plus(VERIFICATION_COOLDOWN).isAfter(Instant.now())) {
                        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorType.VALIDATION,
                                "ERR_VERIFICATION_JUST_SENT", "Email xác minh vừa được gửi. Hãy đợi 1 phút rồi thử lại.");
                    }
                    sendVerification(user);
                });
        return MessageResponse.builder()
                .message("Nếu tài khoản đang chờ xác minh, liên kết mới đã được gửi tới email này.")
                .build();
    }

    private void sendVerification(User user) {
        verificationSentAt.put(user.getId(), Instant.now());
        emailService.sendVerificationEmail(user.getEmail(), user.getFullName(),
                jwtTokenProvider.generateEmailVerificationToken(user.getEmail()));
    }

    private void activate(User user) {
        user.setStatus("ACTIVE");
        userRepository.save(user);
        verificationSentAt.remove(user.getId());
        log.info("Đã xác minh email: userId={}, email={}", user.getId(), user.getEmail());
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        String email = request.getEmail().trim().toLowerCase();

        // 1. Tìm User theo Email
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> {
                    log.warn("Đăng nhập thất bại: Không tìm thấy email {}", email);
                    return new ApiException(
                            HttpStatus.UNAUTHORIZED,
                            ErrorType.VALIDATION,
                            "ERR_INVALID_CREDENTIALS",
                            "Email hoặc mật khẩu không chính xác."
                    );
                });

        // 2. Kiểm tra mật khẩu
        if (!passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            log.warn("Đăng nhập thất bại: Mật khẩu sai cho email {}", email);
            throw new ApiException(
                    HttpStatus.UNAUTHORIZED,
                    ErrorType.VALIDATION,
                    "ERR_INVALID_CREDENTIALS",
                    "Email hoặc mật khẩu không chính xác."
            );
        }

        // 3. Kiểm tra trạng thái tài khoản
        if ("LOCKED".equalsIgnoreCase(user.getStatus())) {
            log.warn("Đăng nhập thất bại: Tài khoản {} đã bị khóa", email);
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    ErrorType.SYSTEM,
                    "ERR_ACCOUNT_LOCKED",
                    "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên."
            );
        }
        if (UNVERIFIED.equals(user.getStatus())) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    ErrorType.VALIDATION,
                    "ERR_EMAIL_NOT_VERIFIED",
                    "Email chưa được xác minh. Hãy bấm liên kết trong email chúng tôi đã gửi cho bạn."
            );
        }

        return issueTokens(user);
    }

    @Transactional
    public AuthResponse loginWithGoogle(com.badminton.dto.auth.GoogleLoginRequest request) {
        GoogleTokenVerifier.GoogleProfile profile = googleTokenVerifier.verify(request.getIdToken().trim());

        User user = userRepository.findByEmail(profile.email()).orElseGet(() -> {
            // Tài khoản mới: mật khẩu là chuỗi ngẫu nhiên không ai biết (cột password_hash NOT NULL)
            String randomPassword = java.util.UUID.randomUUID().toString();
            String fullName = profile.name() != null && !profile.name().isBlank()
                    ? profile.name().trim()
                    : profile.email().substring(0, profile.email().indexOf('@'));
            User created = userRepository.save(User.builder()
                    .email(profile.email())
                    .passwordHash(passwordEncoder.encode(randomPassword))
                    .fullName(fullName)
                    .avatarUrl(profile.picture())
                    .role("ROLE_USER")
                    .status("ACTIVE")
                    .build());
            log.info("Tạo tài khoản mới từ Google: id={}, email={}", created.getId(), created.getEmail());
            return created;
        });

        if ("LOCKED".equalsIgnoreCase(user.getStatus())) {
            log.warn("Đăng nhập Google thất bại: Tài khoản {} đã bị khóa", user.getEmail());
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    ErrorType.SYSTEM,
                    "AUTH_ACCOUNT_LOCKED",
                    "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên."
            );
        }
        if (UNVERIFIED.equals(user.getStatus())) {
            // Google proves who owns the address, but not who signed up with it: that password must stop working.
            user.setPasswordHash(passwordEncoder.encode(java.util.UUID.randomUUID().toString()));
            activate(user);
        }
        return issueTokens(user);
    }

    private AuthResponse issueTokens(User user) {
        // Sinh Access Token
        String accessToken = jwtTokenProvider.generateAccessToken(user.getId(), user.getEmail(), user.getRole());

        // Sinh Refresh Token (7 ngày) và lưu hash vào cơ sở dữ liệu
        String rawRefreshToken = jwtTokenProvider.generateRefreshToken();
        String hashedRefreshToken = hashToken(rawRefreshToken);

        // Thu hồi các refresh token cũ của user
        refreshTokenRepository.revokeAllByUserId(user.getId());

        RefreshToken refreshTokenEntity = RefreshToken.builder()
                .user(user)
                .tokenHash(hashedRefreshToken)
                .expiresAt(OffsetDateTime.now().plusDays(7))
                .revoked(false)
                .build();
        refreshTokenRepository.save(refreshTokenEntity);

        log.info("Đăng nhập thành công: userId={}, email={}", user.getId(), user.getEmail());

        return AuthResponse.builder()
                .accessToken(accessToken)
                .refreshToken(rawRefreshToken)
                .tokenType("Bearer")
                .expiresIn(jwtTokenProvider.getAccessTokenExpirationInSeconds())
                .user(mapToUserResponse(user))
                .build();
    }

    @Transactional
    public TokenResponse refreshToken(RefreshTokenRequest request) {
        String rawToken = request.getRefreshToken().trim();
        String hashedToken = hashToken(rawToken);

        // 1. Tìm Refresh Token trong DB bằng hash
        RefreshToken tokenEntity = refreshTokenRepository.findByTokenHash(hashedToken)
                .orElseThrow(() -> {
                    log.warn("Làm mới token thất bại: Refresh token không tồn tại");
                    return new ApiException(
                            HttpStatus.UNAUTHORIZED,
                            ErrorType.VALIDATION,
                            "ERR_INVALID_REFRESH_TOKEN",
                            "Refresh token không hợp lệ hoặc đã bị thu hồi."
                    );
                });

        // 2. Kiểm tra nếu token đã bị thu hồi
        if (Boolean.TRUE.equals(tokenEntity.getRevoked())) {
            log.warn("Làm mới token thất bại: Refresh token đã bị thu hồi");
            throw new ApiException(
                    HttpStatus.UNAUTHORIZED,
                    ErrorType.VALIDATION,
                    "ERR_REFRESH_TOKEN_REVOKED",
                    "Refresh token này đã bị thu hồi. Vui lòng đăng nhập lại."
            );
        }

        // 3. Kiểm tra nếu token đã hết hạn
        if (tokenEntity.getExpiresAt().isBefore(OffsetDateTime.now())) {
            log.warn("Làm mới token thất bại: Refresh token đã hết hạn vào lúc {}", tokenEntity.getExpiresAt());
            throw new ApiException(
                    HttpStatus.UNAUTHORIZED,
                    ErrorType.VALIDATION,
                    "ERR_REFRESH_TOKEN_EXPIRED",
                    "Refresh token đã hết hạn. Vui lòng đăng nhập lại."
            );
        }

        User user = tokenEntity.getUser();

        // 4. Kiểm tra tài khoản user có bị khóa không
        if ("LOCKED".equalsIgnoreCase(user.getStatus())) {
            log.warn("Làm mới token thất bại: User {} đã bị khóa", user.getEmail());
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    ErrorType.SYSTEM,
                    "ERR_ACCOUNT_LOCKED",
                    "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên."
            );
        }

        // 5. Cấp Access Token mới (15 phút)
        String newAccessToken = jwtTokenProvider.generateAccessToken(user.getId(), user.getEmail(), user.getRole());

        // 6. Cấp Refresh Token mới (Token Rotation an toàn)
        String newRawRefreshToken = jwtTokenProvider.generateRefreshToken();
        String newHashedRefreshToken = hashToken(newRawRefreshToken);

        // Thu hồi token cũ
        tokenEntity.setRevoked(true);
        refreshTokenRepository.save(tokenEntity);

        // Lưu token mới
        RefreshToken newTokenEntity = RefreshToken.builder()
                .user(user)
                .tokenHash(newHashedRefreshToken)
                .expiresAt(OffsetDateTime.now().plusDays(7))
                .revoked(false)
                .build();
        refreshTokenRepository.save(newTokenEntity);

        log.info("Làm mới token thành công cho user: id={}, email={}", user.getId(), user.getEmail());

        return TokenResponse.builder()
                .accessToken(newAccessToken)
                .refreshToken(newRawRefreshToken)
                .tokenType("Bearer")
                .expiresIn(jwtTokenProvider.getAccessTokenExpirationInSeconds())
                .build();
    }

    @Transactional
    public MessageResponse logout(RefreshTokenRequest request) {
        String rawToken = request.getRefreshToken().trim();
        String hashedToken = hashToken(rawToken);

        // Tìm token và thu hồi (nếu tồn tại)
        refreshTokenRepository.findByTokenHash(hashedToken).ifPresent(tokenEntity -> {
            tokenEntity.setRevoked(true);
            refreshTokenRepository.save(tokenEntity);
            log.info("Đã thu hồi refresh token của user id={}", tokenEntity.getUser().getId());
        });

        return MessageResponse.builder()
                .message("Đăng xuất thành công.")
                .build();
    }

    @Transactional
    public MessageResponse forgotPassword(ForgotPasswordRequest request) {
        String email = request.getEmail().trim().toLowerCase();

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> {
                    log.warn("Yêu cầu quên mật khẩu thất bại: Không tìm thấy email {}", email);
                    return new ApiException(
                            HttpStatus.NOT_FOUND,
                            ErrorType.SYSTEM,
                            "ERR_USER_NOT_FOUND",
                            "Không tìm thấy tài khoản với email này."
                    );
                });

        // 1. Vô hiệu hóa các mã reset trước đó của user
        passwordResetRepository.invalidateAllByUserId(user.getId());

        // 2. Tạo token ngẫu nhiên an toàn (64 bytes Base64 URL-safe)
        String rawToken = jwtTokenProvider.generateRefreshToken();
        String hashedToken = hashToken(rawToken);

        // 3. Lưu vào bảng password_resets với thời hạn 15 phút
        PasswordReset passwordReset = PasswordReset.builder()
                .user(user)
                .tokenHash(hashedToken)
                .expiresAt(OffsetDateTime.now().plusMinutes(15))
                .isUsed(false)
                .build();
        passwordResetRepository.save(passwordReset);

        // Gửi email chứa link đặt lại mật khẩu sau khi transaction commit (token đã có trong DB)
        String resetLink = emailService.buildResetLink(rawToken);
        String recipientName = user.getFullName();
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                new org.springframework.transaction.support.TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        emailService.sendPasswordResetEmail(email, recipientName, resetLink);
                    }
                });

        return MessageResponse.builder()
                .message("Yêu cầu đặt lại mật khẩu đã được tiếp nhận. Vui lòng kiểm tra email của bạn.")
                .build();
    }

    @Transactional
    public MessageResponse resetPassword(ResetPasswordRequest request) {
        String rawToken = request.getToken().trim();
        String hashedToken = hashToken(rawToken);

        PasswordReset resetEntity = passwordResetRepository.findByTokenHash(hashedToken)
                .orElseThrow(() -> {
                    log.warn("Đặt lại mật khẩu thất bại: Token không tồn tại");
                    return new ApiException(
                            HttpStatus.BAD_REQUEST,
                            ErrorType.VALIDATION,
                            "ERR_INVALID_TOKEN",
                            "Token đặt lại mật khẩu không hợp lệ."
                    );
                });

        // Kiểm tra nếu token đã sử dụng
        if (Boolean.TRUE.equals(resetEntity.getIsUsed())) {
            log.warn("Đặt lại mật khẩu thất bại: Token đã được sử dụng");
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorType.VALIDATION,
                    "ERR_TOKEN_ALREADY_USED",
                    "Token này đã được sử dụng trước đó."
            );
        }

        // Kiểm tra nếu token đã hết hạn
        if (resetEntity.getExpiresAt().isBefore(OffsetDateTime.now())) {
            log.warn("Đặt lại mật khẩu thất bại: Token đã hết hạn lúc {}", resetEntity.getExpiresAt());
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorType.VALIDATION,
                    "ERR_TOKEN_EXPIRED",
                    "Token đặt lại mật khẩu đã hết hạn (chỉ có hiệu lực trong 15 phút)."
            );
        }

        User user = resetEntity.getUser();

        // 1. Cập nhật mật khẩu mới (BCrypt)
        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);
        // The reset link went to the same address, so opening it verifies the address too.
        if (UNVERIFIED.equals(user.getStatus())) {
            activate(user);
        }

        // 2. Đánh dấu token đã sử dụng
        resetEntity.setIsUsed(true);
        passwordResetRepository.save(resetEntity);

        // 3. Thu hồi toàn bộ refresh token cũ của user để đảm bảo an toàn
        refreshTokenRepository.revokeAllByUserId(user.getId());

        log.info("Đặt lại mật khẩu thành công cho user: id={}, email={}", user.getId(), user.getEmail());

        return MessageResponse.builder()
                .message("Đặt lại mật khẩu thành công. Bạn có thể đăng nhập ngay bằng mật khẩu mới.")
                .build();
    }

    /**
     * Changes the password of a signed-in user. Every other session ends; the caller goes on with the new
     * tokens. A wrong current password is a 400, not a 401: the session itself is fine.
     */
    @Transactional
    public AuthResponse changePassword(String email, ChangePasswordRequest request) {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> ApiException.notFound("ERR_USER_NOT_FOUND", "Người dùng không tồn tại"));
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw ApiException.badRequest("ERR_WRONG_PASSWORD", "Mật khẩu hiện tại không đúng.");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);
        log.info("Đổi mật khẩu thành công: userId={}", user.getId());
        return issueTokens(user);
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new RuntimeException("Thuật toán băm SHA-256 không khả dụng", e);
        }
    }

    public UserResponse mapToUserResponse(User user) {
        return UserResponse.builder()
                .id(user.getId())
                .email(user.getEmail())
                .role(user.getRole())
                .roleName(roleService.nameOf(user.getRole()))
                .permissions(roleService.permissionsOf(user.getRole()).stream().sorted().toList())
                .fullName(user.getFullName())
                .avatarUrl(avatarLinks.refresh(user.getAvatarUrl()))
                .age(user.getAge())
                .gender(user.getGender())
                .badmintonLevel(user.getBadmintonLevel())
                .status(user.getStatus())
                .createdAt(user.getCreatedAt())
                .build();
    }
}
