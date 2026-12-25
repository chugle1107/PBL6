package com.badminton.config;

import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;

import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

class JwtTokenProviderTest {

    private final JwtTokenProvider provider = new JwtTokenProvider(Base64.getEncoder().encodeToString(new byte[64]), 60_000);

    @Test
    void verificationAndAccessTokensAreNotInterchangeable() {
        String verification = provider.generateEmailVerificationToken("a@b.vn");
        assertEquals("a@b.vn", provider.getEmailFromVerificationToken(verification));
        assertNull(provider.getEmailFromToken(verification));

        String access = provider.generateAccessToken(1L, "a@b.vn", "ROLE_USER");
        assertThrows(JwtException.class, () -> provider.getEmailFromVerificationToken(access));
    }
}
