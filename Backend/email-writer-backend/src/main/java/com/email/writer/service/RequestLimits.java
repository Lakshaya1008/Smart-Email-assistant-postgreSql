package com.email.writer.service;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;

/** The app's actual limits, in one place. */
@Service
@RequiredArgsConstructor
public class RequestLimits {

    public static final int GENERATIONS_PER_MINUTE = 8;
    private static final int GENERATIONS_PER_DAY = 200;
    private static final int GUEST_GENERATIONS_PER_ADDRESS = 5; // a day

    /** Which limit refused a visitor who is not signed in. */
    public enum GuestLimit { ADDRESS, ALL_VISITORS, APP }

    private final RateLimiterService limiter;

    /** Gemini calls a day for all users together, so new accounts cannot buy more. */
    @Value("${app.limits.gemini-per-day:500}")
    private int appGenerationsPerDay;

    /** Gemini calls a day for all signed-out visitors together, a part of the app's total. */
    @Value("${app.limits.guest-per-day:50}")
    private int guestGenerationsPerDay;

    public boolean allowGeneration(String username) {
        return limiter.tryAcquire("generate:" + username, GENERATIONS_PER_MINUTE, GENERATIONS_PER_DAY)
                && limiter.tryAcquire("generate-all", appGenerationsPerDay, appGenerationsPerDay);
    }

    /** A call for a signed-out visitor: counted for their address, all visitors and the app, or not at all. */
    public Optional<GuestLimit> allowGuestGeneration(String addressKey) {
        List<RateLimiterService.Window> windows = List.of(
                new RateLimiterService.Window("guest-address:" + addressKey,
                        GUEST_GENERATIONS_PER_ADDRESS, GUEST_GENERATIONS_PER_ADDRESS),
                new RateLimiterService.Window("guest-all", guestGenerationsPerDay, guestGenerationsPerDay),
                new RateLimiterService.Window("generate-all", appGenerationsPerDay, appGenerationsPerDay));
        return limiter.tryAcquireAll(windows).map(full -> GuestLimit.values()[windows.indexOf(full)]);
    }

    /** A retry is one more call to Gemini, so it counts toward the app's daily total too. */
    public boolean allowExtraCall() {
        return limiter.tryAcquire("generate-all", appGenerationsPerDay, appGenerationsPerDay);
    }

    public int remainingGenerations(String username) {
        return limiter.remaining("generate:" + username, GENERATIONS_PER_MINUTE);
    }

    /**
     * Counts every try, per address overall and per account from one address. An account is counted under
     * its username however it was named, so its email is not a second set of tries.
     */
    public boolean allowSignIn(List<String> usernames, String address) {
        return limiter.tryAcquire("sign-in-address:" + address, 20, 200)
                && usernames.stream().map(String::toLowerCase).distinct()
                .allMatch(name -> limiter.tryAcquire("sign-in:" + address + ":" + name, 5, 30));
    }

    public boolean allowSignUp(String address) {
        return limiter.tryAcquire("sign-up:" + address, 5, 20);
    }

    public boolean allowResetRequest(String address) {
        return limiter.tryAcquire("forgot-address:" + address, 5, 20);
    }

    /**
     * Counts a mail: to one inbox at one asker's request, to that inbox whoever asks, and for the whole app
     * (the mail service has a daily allowance). The first is the smallest, so that someone asking for another
     * person's address leaves the owner room to ask too.
     */
    public boolean allowResetMail(String email, String address) {
        return limiter.tryAcquire(resetMailFrom(email, address), 1, 3)
                && limiter.tryAcquire("forgot-mail:" + email.toLowerCase(), 1, 10)
                && limiter.tryAcquire("forgot-all", 20, 200);
    }

    /** Takes the count back for a mail that could not be sent. */
    public void returnResetMail(String email, String address) {
        limiter.giveBack(resetMailFrom(email, address));
        limiter.giveBack("forgot-mail:" + email.toLowerCase());
        limiter.giveBack("forgot-all");
    }

    private static String resetMailFrom(String email, String address) {
        return "forgot-mail-from:" + address + ":" + email.toLowerCase();
    }

    public boolean allowPasswordReset(String address) {
        return limiter.tryAcquire("reset-address:" + address, 10, 50);
    }
}
