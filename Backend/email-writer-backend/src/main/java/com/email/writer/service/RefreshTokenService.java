package com.email.writer.service;

import com.email.writer.entity.User;
import com.email.writer.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Refresh tokens: random, good for a week, and replaced each time one is used. Only hashes are stored.
 * A token that comes back after it was replaced was copied, so its whole sign-in ends.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RefreshTokenService {

    public static final Duration LIFETIME = Duration.ofDays(7);

    /**
     * A replaced token still counts this long: two tabs can send it together, and a page closed
     * before the answer arrived never got the new one.
     */
    private static final long GRACE_MS = 30_000;

    private final JdbcTemplate jdbc;
    private final UserRepository users;
    private final SecureRandom random = new SecureRandom();

    public record Issued(String token, long expiresAt) {
    }

    public record Renewed(User user, Issued refresh) {
    }

    private record Found(long userId, UUID family, int tokenVersion, Long rotatedAt) {
    }

    /** A new sign-in. */
    @Transactional
    public Issued start(User user) {
        return issue(user.getId(), UUID.randomUUID(), user.getTokenVersion());
    }

    /** Swaps a token for a new one. Empty if it is unknown, expired, signed out or used again too late. */
    @Transactional
    public Optional<Renewed> renew(String token) {
        lockOwner(token);
        Found found = find(token).orElse(null);
        if (found == null) {
            return Optional.empty();
        }
        long now = System.currentTimeMillis();
        if (found.rotatedAt() != null && now - found.rotatedAt() > GRACE_MS) {
            log.warn("A replaced refresh token was used again: user {}", found.userId());
            endFamily(found.family());
            return Optional.empty();
        }
        User user = users.findById(found.userId()).orElse(null);
        // The version is compared again: a sign-out may have landed since the row was read.
        if (user == null || !user.isEnabled() || user.getTokenVersion() != found.tokenVersion()) {
            return Optional.empty();
        }
        jdbc.update("UPDATE refresh_tokens SET rotated_at = ? WHERE token_hash = ? AND rotated_at IS NULL",
                now, hash(token));
        return Optional.of(new Renewed(user, issue(found.userId(), found.family(), found.tokenVersion())));
    }

    /** Whose sign-in this token belongs to, while it is still good. */
    public Optional<Long> ownerOf(String token) {
        return find(token).map(Found::userId);
    }

    /** Ends the one sign-in this token belongs to; the account's other sign-ins stay. */
    @Transactional
    public void end(String token) {
        if (token != null) {
            lockOwner(token);
            jdbc.update("DELETE FROM refresh_tokens WHERE family_id = "
                    + "(SELECT family_id FROM refresh_tokens WHERE token_hash = ?)", hash(token));
        }
    }

    /** Clears the rows of an account that signed out. Its raised version has already ended them. */
    public void forget(Long userId) {
        jdbc.update("DELETE FROM refresh_tokens WHERE user_id = ?", userId);
    }

    /**
     * Makes whatever changes one account's tokens take turns, until the transaction ends. Without it,
     * ending a sign-in could miss a token being issued for it at that moment.
     */
    private void lockOwner(String token) {
        if (token != null) {
            jdbc.queryForList("SELECT id FROM users WHERE id = "
                    + "(SELECT user_id FROM refresh_tokens WHERE token_hash = ?) FOR NO KEY UPDATE",
                    Long.class, hash(token));
        }
    }

    private Optional<Found> find(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        List<Found> found = jdbc.query(
                "SELECT t.user_id, t.family_id, t.token_version, t.rotated_at FROM refresh_tokens t "
                        + "JOIN users u ON u.id = t.user_id AND u.token_version = t.token_version "
                        + "WHERE t.token_hash = ? AND t.expires_at > ?",
                (row, n) -> new Found(row.getLong("user_id"), row.getObject("family_id", UUID.class),
                        row.getInt("token_version"), row.getObject("rotated_at", Long.class)),
                hash(token), System.currentTimeMillis());
        return found.stream().findFirst();
    }

    private void endFamily(UUID family) {
        jdbc.update("DELETE FROM refresh_tokens WHERE family_id = ?", family);
    }

    private Issued issue(long userId, UUID family, int tokenVersion) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        long now = System.currentTimeMillis();
        long expiresAt = now + LIFETIME.toMillis();
        jdbc.update("DELETE FROM refresh_tokens WHERE expires_at <= ?", now);
        jdbc.update("INSERT INTO refresh_tokens (token_hash, user_id, family_id, token_version, expires_at) "
                + "VALUES (?, ?, ?, ?, ?)", hash(token), userId, family, tokenVersion, expiresAt);
        return new Issued(token, expiresAt);
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
