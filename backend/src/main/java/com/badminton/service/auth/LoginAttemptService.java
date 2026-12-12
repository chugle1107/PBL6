package com.badminton.service.auth;

import com.badminton.common.dto.ErrorType;
import com.badminton.common.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Slows down password guessing: after too many failed sign-ins for one email (or from one address) within a
 * window, further attempts are refused with 429 until the window has passed. Kept in memory: enough for one
 * backend instance; a restart clears it.
 */
@Service
public class LoginAttemptService {

    static final int MAX_FAILURES_PER_EMAIL = 5;
    static final int MAX_FAILURES_PER_ADDRESS = 20;
    static final Duration WINDOW = Duration.ofMinutes(15);

    private final Map<String, Deque<Instant>> failures = new ConcurrentHashMap<>();
    private final Clock clock;

    public LoginAttemptService() {
        this(Clock.systemUTC());
    }

    LoginAttemptService(Clock clock) {
        this.clock = clock;
    }

    /** Throws 429 when this email or address has used up its failed attempts. */
    public void checkAllowed(String email, String address) {
        Duration wait = longestWait(emailKey(email), MAX_FAILURES_PER_EMAIL);
        Duration byAddress = longestWait(addressKey(address), MAX_FAILURES_PER_ADDRESS);
        if (byAddress.compareTo(wait) > 0) {
            wait = byAddress;
        }
        if (!wait.isZero()) {
            long minutes = Math.max(1, (wait.toSeconds() + 59) / 60);
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorType.VALIDATION, "ERR_TOO_MANY_LOGIN_ATTEMPTS",
                    "Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau " + minutes + " phút hoặc dùng \"Quên mật khẩu\".");
        }
    }

    public void recordFailure(String email, String address) {
        Instant now = clock.instant();
        add(emailKey(email), now);
        add(addressKey(address), now);
    }

    /** A successful sign-in clears the email's count (the address keeps its own, shared by everyone behind it). */
    public void recordSuccess(String email) {
        failures.remove(emailKey(email));
    }

    private void add(String key, Instant now) {
        Deque<Instant> times = failures.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (times) {
            prune(times, now);
            times.addLast(now);
        }
    }

    private Duration longestWait(String key, int limit) {
        Deque<Instant> times = failures.get(key);
        if (times == null) {
            return Duration.ZERO;
        }
        Instant now = clock.instant();
        synchronized (times) {
            prune(times, now);
            if (times.size() < limit) {
                return Duration.ZERO;
            }
            // Blocked until the oldest failure that still counts leaves the window.
            Instant oldestCounting = times.stream().skip(times.size() - limit).findFirst().orElse(now);
            Duration wait = Duration.between(now, oldestCounting.plus(WINDOW));
            return wait.isNegative() ? Duration.ZERO : wait;
        }
    }

    private void prune(Deque<Instant> times, Instant now) {
        Instant cutoff = now.minus(WINDOW);
        while (!times.isEmpty() && times.peekFirst().isBefore(cutoff)) {
            times.pollFirst();
        }
    }

    private static String emailKey(String email) {
        return "email:" + (email == null ? "" : email.trim().toLowerCase(Locale.ROOT));
    }

    private static String addressKey(String address) {
        return "addr:" + (address == null ? "" : address);
    }
}
