package com.badminton.service.auth;

import com.badminton.common.exception.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LoginAttemptServiceTest {

    private static final class MutableClock extends Clock {
        Instant now = Instant.parse("2026-12-12T07:00:00Z");
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private final MutableClock clock = new MutableClock();
    private final LoginAttemptService service = new LoginAttemptService(clock);

    @Test
    void blocksAnEmailAfterFiveFailures_andCaseDoesNotMatter() {
        for (int i = 0; i < LoginAttemptService.MAX_FAILURES_PER_EMAIL; i++) {
            assertThatCode(() -> service.checkAllowed("a@x.com", "1.1.1.1")).doesNotThrowAnyException();
            service.recordFailure("a@x.com", "1.1.1." + i);
        }
        assertThatThrownBy(() -> service.checkAllowed("A@X.com ", "9.9.9.9"))
                .isInstanceOfSatisfying(ApiException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
        assertThatCode(() -> service.checkAllowed("other@x.com", "9.9.9.9")).doesNotThrowAnyException();
    }

    @Test
    void unblocksOnceTheWindowHasPassed() {
        for (int i = 0; i < LoginAttemptService.MAX_FAILURES_PER_EMAIL; i++) {
            service.recordFailure("a@x.com", "1.1.1.1");
        }
        clock.now = clock.now.plus(LoginAttemptService.WINDOW).plus(Duration.ofSeconds(1));
        assertThatCode(() -> service.checkAllowed("a@x.com", "1.1.1.1")).doesNotThrowAnyException();
    }

    @Test
    void successClearsTheEmailCount() {
        for (int i = 0; i < LoginAttemptService.MAX_FAILURES_PER_EMAIL - 1; i++) {
            service.recordFailure("a@x.com", "1.1.1.1");
        }
        service.recordSuccess("a@x.com");
        service.recordFailure("a@x.com", "1.1.1.1");
        assertThatCode(() -> service.checkAllowed("a@x.com", "2.2.2.2")).doesNotThrowAnyException();
    }

    @Test
    void blocksAnAddressTryingManyEmails() {
        for (int i = 0; i < LoginAttemptService.MAX_FAILURES_PER_ADDRESS; i++) {
            service.recordFailure("user" + i + "@x.com", "5.5.5.5");
        }
        assertThatThrownBy(() -> service.checkAllowed("new@x.com", "5.5.5.5")).isInstanceOf(ApiException.class);
    }
}
