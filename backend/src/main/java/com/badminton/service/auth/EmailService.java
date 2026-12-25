package com.badminton.service.auth;

import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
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

    public boolean isConfigured() {
        return username != null && !username.isBlank();
    }

    /** Gửi bất đồng bộ để request đăng ký không phải chờ SMTP. */
    @Async("mailTaskExecutor")
    public void sendVerificationEmail(String to, String fullName, String rawToken) {
        try {
            String body = """
                    <p style="margin:0 0 12px">Xin chào %s,</p>
                    <p style="margin:0">Cảm ơn bạn đã đăng ký BadmintonAI. Bấm nút bên dưới để xác minh email và bắt đầu
                       sử dụng tài khoản. Liên kết có hiệu lực trong <b>24 giờ</b>.</p>
                    """.formatted(displayName(fullName));
            send(to, "Xác minh email BadmintonAI",
                    layout("Xác minh email", body, "Xác minh email", frontendUrl + "/verify-email?token=" + rawToken,
                            "Bạn không đăng ký tài khoản này? Hãy bỏ qua email và đừng bấm nút xác minh."));
            log.info("Đã gửi email xác minh tới {}", to);
        } catch (Exception e) {
            log.error("Gửi email xác minh tới {} thất bại: {}", to, e.getMessage());
        }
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
            String headline = succeeded ? "Phân tích trận đấu đã xong" : "Phân tích trận đấu không thành công";
            String detail = succeeded || errorMessage == null || errorMessage.isBlank() ? "" : """
                    <p style="margin:16px 0 0;padding:12px 16px;background:#FBEDEC;border-left:3px solid #C2413A;color:#16201B">%s</p>
                    """.formatted(HtmlUtils.htmlEscape(errorMessage));
            String body = """
                    <p style="margin:0 0 12px">Xin chào %s,</p>
                    <p style="margin:0">%s <b>%s</b>.</p>%s
                    """.formatted(displayName(fullName),
                    succeeded ? "Kết quả đã sẵn sàng cho trận" : "AI chưa phân tích được trận",
                    HtmlUtils.htmlEscape(matchTitle), detail);
            send(to, headline + ": " + matchTitle.replaceAll("[\\r\\n]+", " "),
                    layout(headline, body, succeeded ? "Xem kết quả" : "Mở trận đấu",
                            frontendUrl + "/matches/" + matchId + (succeeded ? "/replay" : ""),
                            "Bạn nhận được email này vì là người đăng trận đấu."));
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
            String body = """
                    <p style="margin:0 0 12px">Xin chào %s,</p>
                    <p style="margin:0">Bạn vừa yêu cầu đặt lại mật khẩu. Bấm nút bên dưới để chọn mật khẩu mới.
                       Liên kết có hiệu lực trong <b>15 phút</b> và chỉ dùng được một lần.</p>
                    """.formatted(displayName(fullName));
            send(to, "Đặt lại mật khẩu BadmintonAI",
                    layout("Đặt lại mật khẩu", body, "Đặt lại mật khẩu", resetLink,
                            "Bạn không yêu cầu? Hãy bỏ qua email này, mật khẩu hiện tại vẫn giữ nguyên."));
            log.info("Đã gửi email đặt lại mật khẩu tới {}", to);
        } catch (Exception e) {
            log.error("Gửi email đặt lại mật khẩu tới {} thất bại: {}", to, e.getMessage());
        }
    }

    private static String displayName(String fullName) {
        return HtmlUtils.htmlEscape(fullName == null || fullName.isBlank() ? "bạn" : fullName);
    }

    private void send(String to, String subject, String html) throws Exception {
        MimeMessage message = mailSender.createMimeMessage();
        MimeMessageHelper helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
        helper.setFrom(username, "BadmintonAI");
        helper.setTo(to);
        helper.setSubject(subject);
        helper.setText(html, true);
        helper.addInline("logo", new ClassPathResource("mail/logo.png"));
        mailSender.send(message);
    }

    /** Khung chung theo màu của web. Dùng bảng và style nội tuyến vì ứng dụng mail bỏ qua CSS hiện đại. */
    private static String layout(String title, String body, String button, String link, String note) {
        return """
                <!DOCTYPE html>
                <html lang="vi">
                <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
                <body style="margin:0;padding:0;background:#EEF1EE">
                <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="background:#EEF1EE">
                <tr><td align="center" style="padding:32px 12px">
                  <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:8px;overflow:hidden;font-family:'Be Vietnam Pro',Arial,sans-serif;color:#16201B">
                    <tr><td style="background:#16201B;padding:18px 32px">
                      <img src="cid:logo" width="30" height="30" alt="" style="vertical-align:middle;border:0">
                      <span style="vertical-align:middle;padding-left:6px;font-size:19px;font-weight:bold;color:#FFFFFF">Badminton<span style="color:#6FCF97">AI</span></span>
                    </td></tr>
                    <tr><td style="padding:32px 32px 28px;font-size:15px;line-height:1.6">
                      <h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;color:#16201B">%s</h1>
                      %s
                      <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:26px">
                        <tr><td style="background:#2E7D5B;border-radius:6px">
                          <a href="%s" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:bold;color:#FFFFFF;text-decoration:none">%s</a>
                        </td></tr>
                      </table>
                    </td></tr>
                    <tr><td style="padding:20px 32px 26px;border-top:1px solid #E3E8E4;font-size:12px;line-height:1.6;color:#5F6B64">
                      <p style="margin:0 0 10px">%s</p>
                      <p style="margin:0">Nút không bấm được? Dán liên kết này vào trình duyệt:<br>
                        <a href="%s" style="color:#1F5E43;word-break:break-all">%s</a></p>
                    </td></tr>
                  </table>
                </td></tr>
                </table>
                </body>
                </html>
                """.formatted(title, body, link, button, note, link, link);
    }
}
