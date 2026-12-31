package com.email.writer.service;

import com.email.writer.dto.RegisterRequest;
import com.email.writer.entity.User;
import com.email.writer.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestTemplate;

import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * Reset links: a random token that works once, for 30 minutes. Only its hash is stored,
 * so reading the database does not give anyone a working link.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class PasswordResetService {

    private static final long LINK_LIFETIME_MS = 30 * 60_000L;
    private static final String BREVO_URL = "https://api.brevo.com/v3/smtp/email";

    private final UserRepository users;
    private final RequestLimits limits;
    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final RestTemplate restTemplate;
    private final SecureRandom random = new SecureRandom();

    @Value("${app.mail.brevo-key:}")
    private String brevoKey;

    @Value("${app.mail.sender:}")
    private String sender;

    /** Where the link points. Never taken from the request, which anyone can forge. */
    @Value("${app.website-url:}")
    private String websiteUrl;

    public boolean isAvailable() {
        return !brevoKey.isBlank() && !sender.isBlank() && !websiteUrl.isBlank();
    }

    /** Mails a link to each account with this address, if there is one and the limits allow it. */
    public void sendLink(String email, String address) {
        try {
            List<User> found = users.findAllByEmailIgnoreCase(email).stream().filter(User::isEnabled).toList();
            if (found.isEmpty() || !limits.allowResetMail(email, address)) {
                return;
            }
            int sent = 0;
            for (User user : found) {
                try {
                    mailLinkTo(user);
                    sent++;
                } catch (Exception ex) {
                    log.error("Password reset mail failed: {}", kindOf(ex));
                }
            }
            if (sent == 0) {
                limits.returnResetMail(email, address);
            }
        } catch (Exception ex) {
            // Nobody is waiting for this.
            log.error("Password reset mail failed: {}", kindOf(ex));
        }
    }

    /** What went wrong, without the exception's text, which could hold the address. */
    private static String kindOf(Exception ex) {
        return ex instanceof RestClientResponseException refused
                ? "the mail service answered " + refused.getStatusCode().value()
                : ex.getClass().getSimpleName();
    }

    /**
     * Sets the new password and ends every sign-in of the account.
     *
     * @return false if the link is unknown, expired, replaced or already used
     */
    @Transactional
    public boolean reset(String token, String newPassword) {
        // Deleting and reading in one statement: two requests cannot both use the link.
        List<Long> owner = jdbc.queryForList(
                "DELETE FROM password_resets WHERE token_hash = ? AND expires_at > ? RETURNING user_id",
                Long.class, hash(token), System.currentTimeMillis());
        if (owner.isEmpty()) {
            return false;
        }
        jdbc.update("UPDATE users SET password = ?, token_version = token_version + 1 WHERE id = ?",
                passwordEncoder.encode(newPassword), owner.getFirst());
        return true;
    }

    private void mailLinkTo(User user) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

        // After "#", the token stays in the browser and out of the website host's logs.
        String link = websiteUrl.replaceAll("/+$", "") + "/#reset=" + token;
        // Accounts made before the server checked usernames may hold any text; leave such a name out.
        String username = user.getUsername().matches(RegisterRequest.USERNAME_PATTERN)
                ? "Your Answermark username is " + user.getUsername() + ".\n\n"
                : "";
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("api-key", brevoKey);
        HttpEntity<Map<String, Object>> mail = new HttpEntity<>(Map.of(
                "sender", Map.of("name", "Answermark", "email", sender),
                "to", List.of(Map.of("email", user.getEmail())),
                "subject", "Reset your Answermark password",
                "textContent", username + """
                        Choose a new password here. The link works once, for 30 minutes:
                        %s

                        If you did not ask for this, ignore this email. Your password has not changed.
                        """.formatted(link)), headers);

        // Stored only once the mail may have gone, so a refused send leaves an earlier link working.
        try {
            restTemplate.postForEntity(BREVO_URL, mail, String.class);
        } catch (ResourceAccessException noAnswer) {
            // No answer in time does not mean no mail: if it arrives, its link has to work.
            if (noAnswer.getCause() instanceof SocketTimeoutException) {
                store(user, token);
            }
            throw noAnswer;
        }
        store(user, token);
    }

    private void store(User user, String token) {
        jdbc.update("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?) "
                        + "ON CONFLICT (user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at",
                user.getId(), hash(token), System.currentTimeMillis() + LINK_LIFETIME_MS);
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
