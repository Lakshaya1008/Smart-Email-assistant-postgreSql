package com.email.writer.controller;

import com.email.writer.dto.EmailRequest;
import com.email.writer.service.EmailGeneratorService;
import com.email.writer.service.GuestTrialService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Supplier;

/** The free trial: the signed-in email endpoints without an account. Nothing is saved. */
@RestController
@RequestMapping("/api/v1/guest")
@RequiredArgsConstructor
@Slf4j
public class GuestController {

    private static final String COOKIE = "guest_id";

    private final EmailGeneratorService emailGeneratorService;
    private final GuestTrialService trials;

    @PostMapping("/asks")
    public ResponseEntity<?> findAsks(@Valid @RequestBody EmailRequest request,
                                      @CookieValue(name = COOKIE, required = false) String cookie,
                                      HttpServletRequest http) {
        return attempt(cookie, http, () -> emailGeneratorService.findAsks(request));
    }

    @PostMapping("/generate")
    public ResponseEntity<?> generate(@Valid @RequestBody EmailRequest request,
                                      @CookieValue(name = COOKIE, required = false) String cookie,
                                      HttpServletRequest http) {
        return attempt(cookie, http, () -> emailGeneratorService.generateMultipleEmailReplies(request, false));
    }

    @PostMapping("/regenerate")
    public ResponseEntity<?> regenerate(@Valid @RequestBody EmailRequest request,
                                        @CookieValue(name = COOKIE, required = false) String cookie,
                                        HttpServletRequest http) {
        return attempt(cookie, http, () -> emailGeneratorService.generateMultipleEmailReplies(request, true));
    }

    private ResponseEntity<?> attempt(String cookie, HttpServletRequest http, Supplier<Map<String, Object>> work) {
        String id = trials.isId(cookie) ? cookie : trials.newId();
        GuestTrialService.Outcome outcome = trials.tryStart(id, http.getRemoteAddr());
        if (outcome.refusal() != null) {
            return refused(outcome.refusal());
        }
        Map<String, Object> body;
        try {
            body = new LinkedHashMap<>(work.get());
        } catch (RuntimeException ex) {
            trials.giveBack(id);
            throw ex;
        }
        body.put("triesLeft", outcome.triesLeft());
        log.info("Free try used");
        ResponseCookie kept = ResponseCookie.from(COOKIE, id)
                .httpOnly(true)
                .secure(http.isSecure())
                .sameSite("Lax") // the website and the server are on the same site
                .path("/api/v1/guest")
                .maxAge(Duration.ofDays(400)) // the longest browsers keep one
                .build();
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, kept.toString()).body(body);
    }

    private ResponseEntity<?> refused(GuestTrialService.Refusal refusal) {
        // Signing in helps with every limit but the app's own total.
        String error = refusal == GuestTrialService.Refusal.APP ? "rate_limit_exceeded" : "guest_limit";
        String message = switch (refusal) {
            case TRIES_USED -> "You've used your " + GuestTrialService.FREE_TRIES + " free tries. Sign in to keep going.";
            case ADDRESS -> "Today's free tries from your network are used up. Sign in to keep going.";
            case ALL_VISITORS -> "Today's free tries are all used. Sign in to keep going.";
            case APP -> "The app has reached today's limit. Please try again later.";
        };
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of("error", error, "message", message));
    }
}
