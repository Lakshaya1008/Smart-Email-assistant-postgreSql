package com.email.writer.controller;

import com.email.writer.dto.AuthResponse;
import com.email.writer.dto.LoginRequest;
import com.email.writer.dto.RegisterRequest;
import com.email.writer.service.AuthService;
import com.email.writer.service.RequestLimits;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Authentication endpoints — versioned at /api/v1/auth.
 */
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
@Slf4j
public class AuthController {

    private final AuthService authService;
    private final RequestLimits limits;

    @PostMapping("/register")
    public ResponseEntity<?> register(@Valid @RequestBody RegisterRequest request,
                                      HttpServletRequest http) {
        if (!limits.allowSignUp(http.getRemoteAddr())) {
            return tooManyTries();
        }
        log.info("Register attempt for username: {}", request.getUsername());
        AuthResponse res = authService.register(request);
        return ResponseEntity.ok(res);
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@Valid @RequestBody LoginRequest request,
                                   HttpServletRequest http) {
        if (!limits.allowSignIn(request.getUsername(), http.getRemoteAddr())) {
            return tooManyTries();
        }
        log.info("Login attempt for username: {}", request.getUsername());
        AuthResponse res = authService.login(request);
        return ResponseEntity.ok(res);
    }

    /** Ends every sign-in of this account, on all devices. */
    @PostMapping("/logout")
    public ResponseEntity<?> logout(Authentication authentication) {
        if (authentication == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        authService.logout(authentication);
        return ResponseEntity.ok(Map.of("message", "Signed out"));
    }

    private ResponseEntity<?> tooManyTries() {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of(
                "error", "rate_limit_exceeded",
                "message", "Too many tries. Please wait a while and try again."));
    }

    @GetMapping("/test")
    public ResponseEntity<?> test() {
        return ResponseEntity.ok(Map.of("message", "Auth service running"));
    }
}