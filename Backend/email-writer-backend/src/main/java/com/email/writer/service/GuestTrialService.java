package com.email.writer.service;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * The free tries of a visitor who is not signed in. The browser's cookie holds a random id with a fixed number
 * of tries. A cookie can be thrown away, so the address and all visitors together have daily limits too.
 * Neither the id nor the address is stored as written.
 */
@Service
@RequiredArgsConstructor
public class GuestTrialService {

    public static final int FREE_TRIES = 2;
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{43}");

    /** Why no try was given. */
    public enum Refusal { TRIES_USED, ADDRESS, ALL_VISITORS, APP }

    /** Either a refusal, or a try with the number this browser has left after it. */
    public record Outcome(Refusal refusal, int triesLeft) {
    }

    private final JdbcTemplate jdbc;
    private final RequestLimits limits;
    private final SecureRandom random = new SecureRandom();

    /** Keys the hash of an address: there are few enough addresses to guess a plain hash. */
    @Value("${jwt.secret}")
    private String secret;

    public boolean isId(String value) {
        return value != null && ID.matcher(value).matches();
    }

    public String newId() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** Takes one try. A refused request uses up nothing. */
    @Transactional
    public Outcome tryStart(String id, String address) {
        // One statement, so two requests at once cannot both take the last try.
        List<Integer> used = jdbc.queryForList(
                "INSERT INTO guest_visitors (visitor_hash, tries) VALUES (?, 1) "
                        + "ON CONFLICT (visitor_hash) DO UPDATE SET tries = guest_visitors.tries + 1 "
                        + "WHERE guest_visitors.tries < ? RETURNING tries",
                Integer.class, hash(id), FREE_TRIES);
        if (used.isEmpty()) {
            return new Outcome(Refusal.TRIES_USED, 0);
        }
        Optional<RequestLimits.GuestLimit> full = limits.allowGuestGeneration(addressKey(address));
        if (full.isPresent()) {
            TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            return new Outcome(Refusal.valueOf(full.get().name()), 0);
        }
        return new Outcome(null, FREE_TRIES - used.getFirst());
    }

    /**
     * Returns the browser's try when no answer came of it. The daily limits keep the count, so that requests
     * made to fail cannot call the model without end.
     */
    public void giveBack(String id) {
        jdbc.update("UPDATE guest_visitors SET tries = tries - 1 WHERE visitor_hash = ? AND tries > 0", hash(id));
    }

    private static String hash(String id) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private String addressKey(String address) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(
                    mac.doFinal(("guest-address:" + network(address)).getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** One IPv6 connection has a whole /64 of addresses to pick from, so the /64 is what is counted. */
    private static String network(String address) {
        try {
            if (InetAddress.ofLiteral(address) instanceof Inet6Address six) {
                return HexFormat.of().formatHex(six.getAddress(), 0, 8) + "/64";
            }
        } catch (IllegalArgumentException notAnAddress) {
            // counted as written
        }
        return address;
    }
}
