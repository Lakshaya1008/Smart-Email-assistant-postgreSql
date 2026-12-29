package com.email.writer.service;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** The app's actual limits, in one place. */
@Service
@RequiredArgsConstructor
public class RequestLimits {

    public static final int GENERATIONS_PER_MINUTE = 8;
    private static final int GENERATIONS_PER_DAY = 200;

    private final RateLimiterService limiter;

    /** Gemini calls a day for all users together, so new accounts cannot buy more. */
    @Value("${app.limits.gemini-per-day:500}")
    private int appGenerationsPerDay;

    public boolean allowGeneration(String username) {
        return limiter.tryAcquire("generate:" + username, GENERATIONS_PER_MINUTE, GENERATIONS_PER_DAY)
                && limiter.tryAcquire("generate-all", appGenerationsPerDay, appGenerationsPerDay);
    }

    /** A retry is one more call to Gemini, so it counts toward the app's daily total too. */
    public boolean allowExtraCall() {
        return limiter.tryAcquire("generate-all", appGenerationsPerDay, appGenerationsPerDay);
    }

    public int remainingGenerations(String username) {
        return limiter.remaining("generate:" + username, GENERATIONS_PER_MINUTE);
    }

    /** Counts every try, per account from one address and per address overall. */
    public boolean allowSignIn(String username, String address) {
        return limiter.tryAcquire("sign-in-address:" + address, 20, 200)
                && limiter.tryAcquire("sign-in:" + address + ":" + username.toLowerCase(), 5, 30);
    }

    public boolean allowSignUp(String address) {
        return limiter.tryAcquire("sign-up:" + address, 5, 20);
    }

    public boolean allowResetRequest(String address) {
        return limiter.tryAcquire("forgot-address:" + address, 5, 20);
    }

    /** Counts mails really sent: to one inbox, then for the whole app (the mail service has a daily allowance). */
    public boolean allowResetMail(String email) {
        return limiter.tryAcquire("forgot-mail:" + email.toLowerCase(), 1, 3)
                && limiter.tryAcquire("forgot-all", 20, 200);
    }

    public boolean allowPasswordReset(String address) {
        return limiter.tryAcquire("reset-address:" + address, 10, 50);
    }
}
