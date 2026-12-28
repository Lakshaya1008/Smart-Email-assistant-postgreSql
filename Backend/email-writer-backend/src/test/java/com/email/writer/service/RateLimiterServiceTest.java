package com.email.writer.service;

import com.email.writer.repository.RateLimitHitRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = {
        "spring.datasource.url=${TEST_DB_URL:jdbc:postgresql://localhost:5432/emailwriter_test}",
        "spring.datasource.username=${TEST_DB_USERNAME:emailwriter}",
        "spring.datasource.password=${TEST_DB_PASSWORD:emailwriter}",
        "gemini.api.url=http://gemini.test",
        "gemini.api.endpoint=/generate",
        "gemini.api.key=test-key",
        "jwt.secret=test-only-jwt-secret-that-is-long-enough-for-hs512-signing-0123456789"
})
@DisplayName("RateLimiterService on a real database")
class RateLimiterServiceTest {

    @Autowired private RateLimiterService rateLimiter;
    @Autowired private RateLimitHitRepository hits;
    @Autowired private JdbcTemplate jdbc;

    private final String user = "user-" + UUID.randomUUID();

    private boolean request(String bucket) {
        return rateLimiter.tryAcquire(bucket, 8, 200);
    }

    @Test
    @DisplayName("first request is always allowed")
    void firstRequestIsAllowed() {
        assertThat(request(user)).isTrue();
    }

    @Test
    @DisplayName("different users are tracked independently")
    void usersAreIndependent() {
        for (int i = 0; i < 8; i++) request(user);

        assertThat(request(user)).isFalse();
        assertThat(request(user + "-other")).isTrue();
    }

    @Test
    @DisplayName("blocked after 8 requests in one minute")
    void blockedAfterEightInAMinute() {
        for (int i = 0; i < 8; i++) {
            assertThat(request(user)).isTrue();
        }
        assertThat(request(user)).isFalse();
    }

    @Test
    @DisplayName("remaining decreases with each request and stops at 0")
    void remainingCountsDown() {
        assertThat(rateLimiter.remaining(user, 8)).isEqualTo(8);
        request(user);
        assertThat(rateLimiter.remaining(user, 8)).isEqualTo(7);
        for (int i = 0; i < 10; i++) request(user);
        assertThat(rateLimiter.remaining(user, 8)).isZero();
    }

    @Test
    @DisplayName("the daily limit holds even when the minute has room")
    void dailyLimit() {
        assertThat(rateLimiter.tryAcquire(user, 100, 2)).isTrue();
        assertThat(rateLimiter.tryAcquire(user, 100, 2)).isTrue();
        assertThat(rateLimiter.tryAcquire(user, 100, 2)).isFalse();
    }

    @Test
    @DisplayName("counts are in the database, so a restart keeps them")
    void survivesRestart() {
        for (int i = 0; i < 8; i++) request(user);

        RateLimiterService afterRestart = new RateLimiterService(hits, jdbc);

        assertThat(afterRestart.remaining(user, 8)).isZero();
    }

    @Test
    @DisplayName("30 requests at once still get only 8")
    void holdsUnderParallelRequests() {
        List<CompletableFuture<Boolean>> all = IntStream.range(0, 30)
                .mapToObj(i -> CompletableFuture.supplyAsync(() -> request(user)))
                .toList();

        assertThat(all.stream().filter(CompletableFuture::join).count()).isEqualTo(8);
    }
}
