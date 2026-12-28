package com.email.writer.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One counted request. Kept in the database so limits survive a restart. */
@Entity
@Table(name = "rate_limit_hits", indexes = {
        @Index(name = "idx_rate_limit_bucket_at", columnList = "bucket, at_millis"),
        @Index(name = "idx_rate_limit_at", columnList = "at_millis")
})
@Getter
@NoArgsConstructor
@AllArgsConstructor
public class RateLimitHit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 200)
    private String bucket;

    @Column(name = "at_millis", nullable = false)
    private long atMillis;
}
