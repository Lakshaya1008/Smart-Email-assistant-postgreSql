package com.email.writer.controller;

import com.email.writer.dto.AuthResponse;
import com.email.writer.dto.ForgotPasswordRequest;
import com.email.writer.dto.LoginRequest;
import com.email.writer.dto.RegisterRequest;
import com.email.writer.dto.ResetPasswordRequest;
import com.email.writer.service.AuthService;
import com.email.writer.service.PasswordResetService;
import com.email.writer.service.RequestLimits;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.task.TaskExecutor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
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
    private final PasswordResetService passwordResets;
    private final TaskExecutor applicationTaskExecutor;

    @PostMapping("/register")
    public ResponseEntity<?> register(@Valid @RequestBody RegisterRequest request,
                                      HttpServletRequest http) {
        if (!limits.allowSignUp(http.getRemoteAddr())) {
            return tooManyTries();
        }
        AuthResponse res = authService.register(request);
        // Logged by number, and only once it succeeded: what is typed into a box can be a password.
        log.info("Account created: user {}", res.getId());
        return ResponseEntity.ok(res);
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@Valid @RequestBody LoginRequest request,
                                   HttpServletRequest http) {
        List<String> names = authService.signInNames(request.getUsername());
        if (!limits.allowSignIn(names, http.getRemoteAddr())) {
            return tooManyTries();
        }
        AuthResponse res = authService.login(names, request.getPassword());
        log.info("Signed in: user {}", res.getId());
        return ResponseEntity.ok(res);
    }

    /** Answers the same, and as fast, whether or not the address has an account. */
    @PostMapping("/password/forgot")
    public ResponseEntity<?> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request,
                                            HttpServletRequest http) {
        if (!limits.allowResetRequest(http.getRemoteAddr())) {
            return tooManyTries();
        }
        if (!passwordResets.isAvailable()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                    "error", "reset_unavailable",
                    "message", "Password reset isn't available right now. Please try again later."));
        }
        String email = request.getEmail().trim();
        String address = http.getRemoteAddr(); // read now: the request is gone by the time the mail goes
        applicationTaskExecutor.execute(() -> passwordResets.sendLink(email, address));
        return ResponseEntity.ok(Map.of("message", "If an account uses that email, a link is on its way."));
    }

    @PostMapping("/password/reset")
    public ResponseEntity<?> resetPassword(@Valid @RequestBody ResetPasswordRequest request,
                                           HttpServletRequest http) {
        if (!limits.allowPasswordReset(http.getRemoteAddr())) {
            return tooManyTries();
        }
        if (!passwordResets.reset(request.getToken(), request.getPassword())) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "invalid_link",
                    "message", "This link has expired or was already used."));
        }
        return ResponseEntity.ok(Map.of("message", "Password changed"));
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