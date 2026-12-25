package com.badminton.service.auth;

import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.javamail.JavaMailSender;

import jakarta.mail.Multipart;
import jakarta.mail.Part;
import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class EmailServiceTest {

    private final JavaMailSender sender = mock(JavaMailSender.class);
    private final EmailService service = new EmailService(sender, "app@example.com", "http://localhost:5173/", "");

    @Test
    void resetEmailCarriesTheLinkTheLogoAndAnEscapedName() throws Exception {
        String link = service.buildResetLink("abc");

        String html = sentHtml(() -> service.sendPasswordResetEmail("user@example.com", "<b>An</b>", link));

        assertThat(html).contains("href=\"http://localhost:5173/reset-password?token=abc\"", "cid:logo",
                "&lt;b&gt;An&lt;/b&gt;", "15 phút").doesNotContain("<b>An</b>");
    }

    @Test
    void analysisEmailLinksToTheReplayOrShowsTheReason() throws Exception {
        String done = sentHtml(() -> service.sendAnalysisFinishedEmail("user@example.com", "An", "A vs B", 7L, true, null));
        assertThat(done).contains("/matches/7/replay\"", "Xem kết quả");

        clearInvocations(sender);
        String failed = sentHtml(() -> service.sendAnalysisFinishedEmail("user@example.com", "An", "A vs B", 7L, false, "Video <lỗi>"));
        assertThat(failed).contains("/matches/7\"", "Video &lt;lỗi&gt;").doesNotContain("/replay");
    }

    private String sentHtml(Runnable call) throws Exception {
        when(sender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        call.run();
        ArgumentCaptor<MimeMessage> sent = ArgumentCaptor.forClass(MimeMessage.class);
        verify(sender).send(sent.capture());
        sent.getValue().saveChanges();
        return html(sent.getValue());
    }

    private static String html(Part part) throws Exception {
        if (part.isMimeType("text/html")) return (String) part.getContent();
        if (part.getContent() instanceof Multipart parts) {
            for (int i = 0; i < parts.getCount(); i++) {
                String found = html(parts.getBodyPart(i));
                if (found != null) return found;
            }
        }
        return null;
    }
}
