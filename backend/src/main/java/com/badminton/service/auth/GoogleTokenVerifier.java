package com.badminton.service.auth;

import com.badminton.common.dto.ErrorType;
import com.badminton.common.exception.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * Xác thực Google ID token bằng endpoint chính thức của Google (tokeninfo).
 * Google tự kiểm tra chữ ký và thời hạn; ta kiểm tra thêm audience và email_verified.
 */
@Slf4j
@Component
public class GoogleTokenVerifier {

    private static final String TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo?id_token=";

    private final String clientId;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public GoogleTokenVerifier(@Value("${google.client-id:}") String clientId) {
        this.clientId = clientId;
    }

    public record GoogleProfile(String email, String name, String picture) {}

    public GoogleProfile verify(String idToken) {
        if (clientId == null || clientId.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorType.SYSTEM,
                    "AUTH_GOOGLE_NOT_CONFIGURED",
                    "Đăng nhập Google chưa được cấu hình (thiếu GOOGLE_CLIENT_ID).");
        }

        JsonNode claims;
        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(TOKENINFO_URL + URLEncoder.encode(idToken, StandardCharsets.UTF_8)))
                    .timeout(Duration.ofSeconds(10))
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                log.warn("Google từ chối ID token, status={}", response.statusCode());
                throw invalidToken();
            }
            claims = objectMapper.readTree(response.body());
        } catch (ApiException e) {
            throw e;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw invalidToken();
        } catch (Exception e) {
            log.error("Không thể xác thực Google ID token: {}", e.getMessage());
            throw new ApiException(HttpStatus.BAD_GATEWAY, ErrorType.SYSTEM,
                    "AUTH_GOOGLE_UNAVAILABLE", "Không thể kết nối tới Google. Vui lòng thử lại sau.");
        }

        if (!clientId.equals(claims.path("aud").asText())) {
            log.warn("Google ID token có audience không khớp");
            throw invalidToken();
        }
        if (!"true".equalsIgnoreCase(claims.path("email_verified").asText())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorType.VALIDATION,
                    "AUTH_GOOGLE_EMAIL_NOT_VERIFIED", "Email Google chưa được xác minh.");
        }
        String email = claims.path("email").asText("");
        if (email.isBlank()) {
            throw invalidToken();
        }
        return new GoogleProfile(email.trim().toLowerCase(),
                claims.path("name").asText(null),
                claims.path("picture").asText(null));
    }

    private ApiException invalidToken() {
        return new ApiException(HttpStatus.UNAUTHORIZED, ErrorType.VALIDATION,
                "AUTH_GOOGLE_INVALID_TOKEN", "Google ID token không hợp lệ hoặc đã hết hạn.");
    }
}
