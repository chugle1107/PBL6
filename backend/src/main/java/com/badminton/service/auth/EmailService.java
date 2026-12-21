package com.badminton.service.auth;

import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.nio.charset.StandardCharsets;

@Slf4j
@Service
public class EmailService {

    private final JavaMailSender mailSender;
    private final String username;
    private final String frontendUrl;

    public EmailService(JavaMailSender mailSender,
                        @Value("${spring.mail.username:}") String username,
                        @Value("${app.frontend-url}") String frontendUrl,
                        @Value("${mail.ssl-trust:}") String sslTrust) {
        this.mailSender = mailSender;
        // Chỉ dùng khi mạng/diệt virus chèn chứng chỉ riêng gây lỗi PKIX (đặt MAIL_SSL_TRUST=smtp.gmail.com)
        if (sslTrust != null && !sslTrust.isBlank() && mailSender instanceof JavaMailSenderImpl impl) {
            impl.getJavaMailProperties().put("mail.smtp.ssl.trust", sslTrust.trim());
            log.warn("Bỏ qua kiểm tra chứng chỉ SSL cho SMTP host: {}", sslTrust.trim());
        }
        this.username = username;
        this.frontendUrl = frontendUrl.replaceAll("/+$", "");
    }

    public String buildResetLink(String rawToken) {
        return frontendUrl + "/reset-password?token=" + rawToken;
    }

    /** Báo cho chủ trận biết phân tích đã xong hoặc thất bại. */
    @Async("mailTaskExecutor")
    public void sendAnalysisFinishedEmail(String to, String fullName, String matchTitle, Long matchId,
                                          boolean succeeded, String errorMessage) {
        if (username == null || username.isBlank()) {
            log.warn("Chưa cấu hình MAIL_USERNAME/MAIL_PASSWORD, không gửi email báo phân tích trận {}", matchId);
            return;
        }
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
            helper.setFrom(username, "BadmintonAI");
            helper.setTo(to);
            String headline = succeeded ? "Phân tích trận đấu đã xong" : "Phân tích trận đấu không thành công";
            helper.setSubject(headline + ": " + matchTitle.replaceAll("[\\r\\n]+", " "));
            String name = HtmlUtils.htmlEscape(fullName == null || fullName.isBlank() ? "bạn" : fullName);
            String link = frontendUrl + "/matches/" + matchId + (succeeded ? "/replay" : "");
            String detail = succeeded || errorMessage == null || errorMessage.isBlank()
                    ? "" : "<p>" + HtmlUtils.htmlEscape(errorMessage) + "</p>";
            helper.setText("""
                    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a">
                      <h2 style="color:#007aff">BadmintonAI</h2>
                      <p>Xin chào %s,</p>
                      <p>%s: <b>%s</b>.</p>
                      %s
                      <p style="margin:24px 0">
                        <a href="%s" style="background:#007aff;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:bold">%s</a>
                      </p>
                      <p style="font-size:13px;color:#64748b">Nếu nút không hoạt động, hãy dán liên kết này vào trình duyệt:<br>%s</p>
                    </div>
                    """.formatted(name, headline, HtmlUtils.htmlEscape(matchTitle), detail, link,
                    succeeded ? "Xem kết quả" : "Mở trận đấu", link), true);
            mailSender.send(message);
            log.info("Đã gửi email báo phân tích trận {} tới {}", matchId, to);
        } catch (Exception e) {
            log.error("Gửi email báo phân tích trận {} thất bại: {}", matchId, e.getMessage());
        }
    }

    /** Gửi bất đồng bộ để request quên mật khẩu không phải chờ SMTP. */
    @Async("mailTaskExecutor")
    public void sendPasswordResetEmail(String to, String fullName, String resetLink) {
        if (username == null || username.isBlank()) {
            log.warn("Chưa cấu hình MAIL_USERNAME/MAIL_PASSWORD, không gửi email thật. Link đặt lại mật khẩu cho {}: {}",
                    to, resetLink);
            return;
        }
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, false, StandardCharsets.UTF_8.name());
            helper.setFrom(username, "BadmintonAI");
            helper.setTo(to);
            helper.setSubject("Đặt lại mật khẩu BadmintonAI");
            String name = HtmlUtils.htmlEscape(fullName == null || fullName.isBlank() ? "bạn" : fullName);
            helper.setText("""
                    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a">
                      <h2 style="color:#007aff">BadmintonAI</h2>
                      <p>Xin chào %s,</p>
                      <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn.
                         Nhấn nút bên dưới để đặt mật khẩu mới. Liên kết có hiệu lực trong <b>15 phút</b>.</p>
                      <p style="margin:24px 0">
                        <a href="%s" style="background:#007aff;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:bold">Đặt lại mật khẩu</a>
                      </p>
                      <p style="font-size:13px;color:#64748b">Nếu nút không hoạt động, hãy dán liên kết này vào trình duyệt:<br>%s</p>
                      <p style="font-size:13px;color:#64748b">Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>
                    </div>
                    """.formatted(name, resetLink, resetLink), true);
            mailSender.send(message);
            log.info("Đã gửi email đặt lại mật khẩu tới {}", to);
        } catch (Exception e) {
            log.error("Gửi email đặt lại mật khẩu tới {} thất bại: {}", to, e.getMessage());
        }
    }
}
