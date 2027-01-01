package com.email.writer.service;

import com.email.writer.dto.AuthResponse;
import com.email.writer.dto.RegisterRequest;
import com.email.writer.entity.User;
import com.email.writer.security.JwtUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Handles registration and authentication logic.
 * - Passwords are encoded with BCrypt
 * - A short-lived JWT and a refresh token are made on success
 */
@Service
@RequiredArgsConstructor
public class AuthService {

    /** Says neither yes nor no to "does this address have an account?". */
    public static final String SIGN_UP_REFUSED =
            "We couldn't create an account with those details. If you've signed up before, sign in or reset your password.";

    public static final String SIGN_IN_REFUSED = "Invalid username, email or password";

    private final UserService userService;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final AuthenticationManager authenticationManager;
    private final RefreshTokenService refreshTokens;

    public AuthResponse register(RegisterRequest request) {
        refuseIfTaken(request);

        User user = new User();
        user.setUsername(request.getUsername());
        user.setEmail(request.getEmail());
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setFirstName(request.getFirstName());
        user.setLastName(request.getLastName());
        user.setIsActive(true);

        User saved;
        try {
            saved = userService.save(user);
        } catch (DataIntegrityViolationException ex) {
            refuseIfTaken(request); // someone else took the name or address since the check above
            throw ex;
        }

        return signedIn(saved, refreshTokens.start(saved));
    }

    private void refuseIfTaken(RegisterRequest request) {
        if (userService.existsByUsername(request.getUsername()))
            throw new RuntimeException("Username already exists");
        if (userService.existsByEmail(request.getEmail()))
            throw new RuntimeException(SIGN_UP_REFUSED);
    }

    /**
     * The usernames that the sign-in box can mean: what was typed, if it is a username, and every account
     * of that email (one address can hold several, with different capitals). What was typed, when it is
     * neither, so that it is limited and takes as long to refuse as a wrong password.
     */
    public List<String> signInNames(String typed) {
        Set<String> names = new LinkedHashSet<>();
        if (userService.existsByUsername(typed)) {
            names.add(typed);
        }
        if (typed.contains("@")) {
            userService.findAllByEmail(typed).stream()
                    // The capitals as typed come first, then the older account.
                    .sorted(Comparator.comparing((User user) -> !typed.equals(user.getEmail()))
                            .thenComparing(User::getId))
                    .forEach(user -> names.add(user.getUsername()));
        }
        return names.isEmpty() ? List.of(typed) : List.copyOf(names);
    }

    /** Signs in the first of these accounts that has this password. */
    public AuthResponse login(List<String> names, String password) {
        for (String name : names) {
            try {
                Authentication auth = authenticationManager.authenticate(
                        new UsernamePasswordAuthenticationToken(name, password));
                User user = (User) auth.getPrincipal();
                return signedIn(user, refreshTokens.start(user));
            } catch (AuthenticationException ex) {
                // Not this account. Which one it was, or whether there is one, is not said.
            }
        }
        throw new BadCredentialsException(SIGN_IN_REFUSED);
    }

    /** A new access token for a browser that still holds a good refresh token. */
    public Optional<AuthResponse> renew(String refreshToken) {
        return refreshTokens.renew(refreshToken).map(renewed -> signedIn(renewed.user(), renewed.refresh()));
    }

    /** Makes every token issued so far invalid. */
    public void logout(Long userId) {
        userService.endSignIns(userId);
        refreshTokens.forget(userId);
    }

    private AuthResponse signedIn(User user, RefreshTokenService.Issued refresh) {
        AuthResponse response = new AuthResponse(jwtUtil.generateToken(user), user.getId(), user.getUsername(),
                user.getEmail(), user.getFirstName(), user.getLastName());
        response.setRefreshToken(refresh.token());
        response.setRefreshExpiresAt(refresh.expiresAt());
        return response;
    }

    /**
     * Helper to get currently authenticated user from Spring Security context
     */
    public User getCurrentUser(org.springframework.security.core.Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new RuntimeException("User not authenticated");
        }
        String username = authentication.getName();
        return userService.findByUsername(username);
    }
}
