package com.email.writer.controller;

import com.email.writer.dto.EmailRequest;
import com.email.writer.service.AuthService;
import com.email.writer.service.EmailGeneratorService;
import com.email.writer.service.RequestLimits;
import com.email.writer.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Email generation endpoints — versioned at /api/v1/email.
 * Server-side rate limiting added via RateLimiterService.
 */
@RestController
@RequestMapping("/api/v1/email")
@RequiredArgsConstructor
@Slf4j
public class EmailGeneratorController {

    private final EmailGeneratorService emailGeneratorService;
    private final AuthService           authService;
    private final RequestLimits         limits;

    @PostMapping("/generate")
    public ResponseEntity<?> generateEmail(
            @Valid @RequestBody EmailRequest request,
            Authentication authentication) {

        User user = authService.getCurrentUser(authentication);

        // Server-side rate limit — cannot be bypassed by the client
        if (!limits.allowGeneration(user.getUsername())) {
            log.warn("Rate limit exceeded for user {}", user.getUsername());
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of(
                            "error",   "rate_limit_exceeded",
                            "message", "The request limit is reached (8 per minute / 200 per day each, and a daily total for the app). Please try again later."
                    ));
        }

        log.info("Email generate for user {} (subject={})", user.getUsername(), request.getSubject());

        Map<String, Object> result = emailGeneratorService.generateMultipleEmailReplies(request, false);

        return ResponseEntity.ok()
                .header("X-RateLimit-Remaining", String.valueOf(limits.remainingGenerations(user.getUsername())))
                .body(result);
    }

    @PostMapping("/asks")
    public ResponseEntity<?> findAsks(
            @Valid @RequestBody EmailRequest request,
            Authentication authentication) {

        User user = authService.getCurrentUser(authentication);

        if (!limits.allowGeneration(user.getUsername())) {
            log.warn("Rate limit exceeded for user {} on asks", user.getUsername());
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of(
                            "error",   "rate_limit_exceeded",
                            "message", "The request limit is reached (8 per minute / 200 per day each, and a daily total for the app). Please try again later."
                    ));
        }

        log.info("Email asks for user {}", user.getUsername());
        return ResponseEntity.ok()
                .header("X-RateLimit-Remaining", String.valueOf(limits.remainingGenerations(user.getUsername())))
                .body(emailGeneratorService.findAsks(request));
    }

    @PostMapping("/regenerate")
    public ResponseEntity<?> regenerateEmail(
            @Valid @RequestBody EmailRequest request,
            Authentication authentication) {

        User user = authService.getCurrentUser(authentication);

        if (!limits.allowGeneration(user.getUsername())) {
            log.warn("Rate limit exceeded for user {} on regenerate", user.getUsername());
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of(
                            "error",   "rate_limit_exceeded",
                            "message", "You have reached the request limit. Please wait before trying again."
                    ));
        }

        log.info("Email regenerate for user {} (subject={})", user.getUsername(), request.getSubject());
        Map<String, Object> result = emailGeneratorService.generateMultipleEmailReplies(request, true);
        return ResponseEntity.ok(result);
    }

    @PostMapping("/generate-single")
    public ResponseEntity<?> generateSingle(
            @Valid @RequestBody EmailRequest request,
            Authentication authentication) {

        User user = authService.getCurrentUser(authentication);

        if (!limits.allowGeneration(user.getUsername())) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("error", "rate_limit_exceeded", "message", "Request limit reached. Please wait."));
        }

        Map<String, String> response = emailGeneratorService.generateEmailReply(request);
        return ResponseEntity.ok(Map.of(
                "summary", response.getOrDefault("summary", ""),
                "reply",   response.getOrDefault("reply",   "")
        ));
    }

    /**
     * Lightweight ping — NO Gemini call, safe for cron job keepalive.
     * Use this URL in cron-job.org / UptimeRobot.
     */
    @GetMapping("/ping")
    public ResponseEntity<?> ping() {
        return ResponseEntity.ok(Map.of("status", "ok", "service", "email-generator"));
    }
}