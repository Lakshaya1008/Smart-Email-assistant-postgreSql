package com.email.writer.repository;

import com.email.writer.entity.RateLimitHit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RateLimitHitRepository extends JpaRepository<RateLimitHit, Long> {

    long countByBucketAndAtMillisGreaterThan(String bucket, long since);

    @Modifying
    @Query("DELETE FROM RateLimitHit h WHERE h.atMillis <= :cutoff")
    void deleteOlderThan(@Param("cutoff") long cutoff);
}
