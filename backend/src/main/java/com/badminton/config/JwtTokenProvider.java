package com.badminton.config;

import io.jsonwebtoken.*;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Date;

@Slf4j
@Component
public class JwtTokenProvider {

    private final SecretKey secretKey;
    private final long accessTokenExpirationMs;

    // Refresh Token sống 7 ngày (7 * 24 * 60 * 60 * 1000)
    private static final long REFRESH_TOKEN_EXPIRATION_MS = 7L * 24 * 60 * 60 * 1000;

    private static final long EMAIL_VERIFICATION_EXPIRATION_MS = 24L * 60 * 60 * 1000;
    private static final String EMAIL_VERIFICATION = "email-verification";

    public JwtTokenProvider(
            @Value("${jwt.secret}") String secret,
            @Value("${jwt.expiration-ms:1800000}") long accessTokenExpirationMs // 30 phút
    ) {
        byte[] keyBytes = Decoders.BASE64.decode(secret);
        this.secretKey = Keys.hmacShaKeyFor(keyBytes);
        this.accessTokenExpirationMs = accessTokenExpirationMs;
    }

    /**
     * Sinh JWT Access Token (15 phút)
     */
    public String generateAccessToken(Long userId, String email, String role) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + accessTokenExpirationMs);

        return Jwts.builder()
                .subject(email)
                .claim("userId", userId)
                .claim("role", role)
                .issuedAt(now)
                .expiration(expiryDate)
                .signWith(secretKey)
                .compact();
    }

    /**
     * Sinh Refresh Token ngẫu nhiên (dạng chuỗi Base64 an toàn 64 bytes)
     */
    public String generateRefreshToken() {
        byte[] randomBytes = new byte[64];
        new SecureRandom().nextBytes(randomBytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
    }

    /**
     * The token of an email verification link (24 h). It has a purpose and no subject, so it cannot be used to
     * sign in, and an access token cannot be used to verify an address.
     */
    public String generateEmailVerificationToken(String email) {
        Date now = new Date();
        return Jwts.builder()
                .claim("purpose", EMAIL_VERIFICATION)
                .claim("email", email)
                .issuedAt(now)
                .expiration(new Date(now.getTime() + EMAIL_VERIFICATION_EXPIRATION_MS))
                .signWith(secretKey)
                .compact();
    }

    /** The address a verification token was sent to; throws JwtException when it is expired or not one of ours. */
    public String getEmailFromVerificationToken(String token) {
        return Jwts.parser()
                .verifyWith(secretKey)
                .require("purpose", EMAIL_VERIFICATION)
                .build()
                .parseSignedClaims(token)
                .getPayload()
                .get("email", String.class);
    }

    public long getAccessTokenExpirationInSeconds() {
        return accessTokenExpirationMs / 1000;
    }

    public long getRefreshTokenExpirationMs() {
        return REFRESH_TOKEN_EXPIRATION_MS;
    }

    public String getEmailFromToken(String token) {
        Claims claims = parseClaims(token);
        return claims.getSubject();
    }

    public Long getUserIdFromToken(String token) {
        Claims claims = parseClaims(token);
        return claims.get("userId", Long.class);
    }

    public boolean validateToken(String token) {
        try {
            Jwts.parser().verifyWith(secretKey).build().parseSignedClaims(token);
            return true;
        } catch (JwtException | IllegalArgumentException e) {
            log.warn("Token JWT không hợp lệ: {}", e.getMessage());
            return false;
        }
    }

    private Claims parseClaims(String token) {
        return Jwts.parser()
                .verifyWith(secretKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}

