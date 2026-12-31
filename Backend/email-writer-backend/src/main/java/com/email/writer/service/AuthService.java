package com.email.writer.service;

import com.email.writer.dto.AuthResponse;
import com.email.writer.dto.LoginRequest;
import com.email.writer.dto.RegisterRequest;
import com.email.writer.entity.User;
import com.email.writer.security.JwtUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * Handles registration and authentication logic.
 * - Passwords are encoded with BCrypt
 * - JWT tokens are generated on success
 */
@Service
@RequiredArgsConstructor
public class AuthService {

    /** Says neither yes nor no to "does this address have an account?". */
    public static final String SIGN_UP_REFUSED =
            "We couldn't create an account with those details. If you've signed up before, sign in or reset your password.";

    private final UserService userService;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final AuthenticationManager authenticationManager;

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

        String token = jwtUtil.generateToken(saved);

        return new AuthResponse(token, saved.getId(), saved.getUsername(), saved.getEmail(), saved.getFirstName(), saved.getLastName());
    }

    private void refuseIfTaken(RegisterRequest request) {
        if (userService.existsByUsername(request.getUsername()))
            throw new RuntimeException("Username already exists");
        if (userService.existsByEmail(request.getEmail()))
            throw new RuntimeException(SIGN_UP_REFUSED);
    }

    public AuthResponse login(LoginRequest req) {
        try {
            Authentication auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(req.getUsername(), req.getPassword())
            );
            User user = (User) auth.getPrincipal();
            String token = jwtUtil.generateToken(user);
            return new AuthResponse(token, user.getId(), user.getUsername(), user.getEmail(), user.getFirstName(), user.getLastName());
        } catch (Exception ex) {
            throw new BadCredentialsException("Invalid username or password");
        }
    }

    /** Makes every token issued so far invalid. */
    public void logout(Authentication authentication) {
        userService.endSignIns(getCurrentUser(authentication).getId());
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
