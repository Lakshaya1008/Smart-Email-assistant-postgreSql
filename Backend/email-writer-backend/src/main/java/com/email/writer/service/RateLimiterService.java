package com.email.writer.service;

import com.email.writer.entity.RateLimitHit;
import com.email.writer.repository.RateLimitHitRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

/**
 * Sliding-window limits (per minute and per day) on any named bucket: a user's
 * generations, sign-in tries, sign-ups from one address, the app-wide total.
 * Counts are stored in the database, so a restart does not reset them.
 */
@Service
@RequiredArgsConstructor
public class RateLimiterService {

    private static final long ONE_MINUTE_MS = 60_000L;
    private static final long ONE_DAY_MS = 86_400_000L;
    private static final int MAX_BUCKET_LENGTH = 200;

    private final RateLimitHitRepository hits;
    private final JdbcTemplate jdbc;

    /** A count one request needs: its bucket, and how many that holds in a minute and in a day. */
    public record Window(String bucket, int perMinute, int perDay) {
    }

    /**
     * Counts this request unless the bucket is already full.
     *
     * @return false if the request is over either limit
     */
    @Transactional
    public boolean tryAcquire(String bucket, int perMinute, int perDay) {
        return tryAcquireAll(List.of(new Window(bucket, perMinute, perDay))).isEmpty();
    }

    /**
     * Counts this request in every bucket, or in none when one of them is full.
     *
     * @return the first full one, or empty when the request was counted
     */
    @Transactional
    public Optional<Window> tryAcquireAll(List<Window> windows) {
        // One request per bucket at a time, otherwise parallel requests all see room. Every lock is taken
        // before the delete: a request holding deleted rows while it waits for a lock could deadlock.
        windows.forEach(window -> jdbc.queryForList(
                "SELECT pg_advisory_xact_lock(hashtext(?))", shorten(window.bucket())));

        long now = System.currentTimeMillis();
        hits.deleteOlderThan(now - ONE_DAY_MS);
        for (Window window : windows) {
            String key = shorten(window.bucket());
            if (hits.countByBucketAndAtMillisGreaterThan(key, now - ONE_MINUTE_MS) >= window.perMinute()
                    || hits.countByBucketAndAtMillisGreaterThan(key, now - ONE_DAY_MS) >= window.perDay()) {
                return Optional.of(window);
            }
        }
        windows.forEach(window -> hits.save(new RateLimitHit(null, shorten(window.bucket()), now)));
        return Optional.empty();
    }

    /** Removes the newest count of a bucket, for something that was counted and then did not happen. */
    public void giveBack(String bucket) {
        jdbc.update("DELETE FROM rate_limit_hits WHERE id = (SELECT id FROM rate_limit_hits "
                + "WHERE bucket = ? ORDER BY at_millis DESC, id DESC LIMIT 1)", shorten(bucket));
    }

    public int remaining(String bucket, int perMinute) {
        long since = System.currentTimeMillis() - ONE_MINUTE_MS;
        long used = hits.countByBucketAndAtMillisGreaterThan(shorten(bucket), since);
        return (int) Math.max(0, perMinute - used);
    }

    private String shorten(String bucket) {
        return bucket.length() <= MAX_BUCKET_LENGTH ? bucket : bucket.substring(0, MAX_BUCKET_LENGTH);
    }
}
