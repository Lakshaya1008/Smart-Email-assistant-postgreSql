package com.email.writer.controller;

import com.email.writer.dto.AuthResponse;
import com.email.writer.dto.ForgotPasswordRequest;
import com.email.writer.dto.LoginRequest;
import com.email.writer.dto.RegisterRequest;
import com.email.writer.dto.ResetPasswordRequest;
import com.email.writer.service.AuthService;
import com.email.writer.service.PasswordResetService;
import com.email.writer.service.RefreshTokenService;
import com.email.writer.service.RequestLimits;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.task.TaskExecutor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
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
    private final RefreshTokenService refreshTokens;

    private static final String REFRESH_COOKIE = "answermark_refresh";

    @PostMapping("/register")
    public ResponseEntity<?> register(@Valid @RequestBody RegisterRequest request,
                                      @CookieValue(name = REFRESH_COOKIE, required = false) String cookie,
                                      HttpServletRequest http) {
        if (!limits.allowSignUp(http.getRemoteAddr())) {
            return tooManyTries();
        }
        AuthResponse res = authService.register(request);
        // Logged by number, and only once it succeeded: what is typed into a box can be a password.
        log.info("Account created: user {}", res.getId());
        refreshTokens.end(cookie); // the sign-in this browser held before
        return withCookie(res);
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@Valid @RequestBody LoginRequest request,
                                   @CookieValue(name = REFRESH_COOKIE, required = false) String cookie,
                                   HttpServletRequest http) {
        List<String> names = authService.signInNames(request.getUsername());
        if (!limits.allowSignIn(names, http.getRemoteAddr())) {
            return tooManyTries();
        }
        AuthResponse res = authService.login(names, request.getPassword());
        log.info("Signed in: user {}", res.getId());
        refreshTokens.end(cookie);
        return withCookie(res);
    }

    /** A new access token, and a new cookie in place of the one sent. */
    @PostMapping("/refresh")
    public ResponseEntity<?> refresh(@CookieValue(name = REFRESH_COOKIE, required = false) String cookie) {
        return authService.renew(cookie)
                .<ResponseEntity<?>>map(this::withCookie)
                .orElseGet(() -> ResponseEntity.status(HttpStatus.UNAUTHORIZED).build());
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

    /**
     * Ends every sign-in of this account, on all devices. The cookie alone is enough: the access token
     * has usually run out by the time somebody comes back to sign out.
     */
    @PostMapping("/logout")
    public ResponseEntity<?> logout(Authentication authentication,
                                    @CookieValue(name = REFRESH_COOKIE, required = false) String cookie) {
        Long userId = authentication != null
                ? authService.getCurrentUser(authentication).getId()
                : refreshTokens.ownerOf(cookie).orElse(null);
        String cleared = cookie("", Duration.ZERO);
        if (userId == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).header(HttpHeaders.SET_COOKIE, cleared).build();
        }
        authService.logout(userId);
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cleared).body(Map.of("message", "Signed out"));
    }

    private ResponseEntity<?> withCookie(AuthResponse res) {
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie(res.getRefreshToken(), RefreshTokenService.LIFETIME))
                .body(res);
    }

    private static String cookie(String value, Duration maxAge) {
        return ResponseCookie.from(REFRESH_COOKIE, value)
                .httpOnly(true)
                .secure(true) // browsers still keep it on http://localhost
                .sameSite("Strict") // the website and the server are on the same site
                .path("/api/v1/auth")
                .maxAge(maxAge)
                .build()
                .toString();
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