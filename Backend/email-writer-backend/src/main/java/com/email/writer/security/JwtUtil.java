package com.email.writer.security;

import com.email.writer.entity.User;
import io.jsonwebtoken.*;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.util.Date;
import java.util.Map;
import java.util.function.Function;

/**
 * Utility class for creating and validating JWT tokens (jjwt).
 *
 * Removed: generateToken(Map<String, Object> extraClaims, String subject)
 * overload — was never called anywhere in the codebase. Dead code.
 * The single-arg generateToken(UserDetails) is the only one used.
 */
@Component
public class JwtUtil {

    @Value("${jwt.secret}")
    private String secret;

    @Value("${jwt.expiration}")
    private long jwtExpiration;

    /** HS512 needs 64 bytes. Checked at startup, not after a sign-up is half done. */
    @PostConstruct
    void checkSecret() {
        if (secret.getBytes().length < 64) {
            throw new IllegalStateException("JWT_SECRET must be at least 64 characters long");
        }
    }

    private SecretKey getSigningKey() {
        return Keys.hmacShaKeyFor(secret.getBytes());
    }

    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parserBuilder()
                .setSigningKey(getSigningKey())
                .build()
                .parseClaimsJws(token)
                .getBody();
    }

    private Boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    public String generateToken(UserDetails userDetails) {
        return createToken(Map.of("ver", tokenVersion(userDetails)), userDetails.getUsername());
    }

    private int tokenVersion(UserDetails userDetails) {
        return userDetails instanceof User user ? user.getTokenVersion() : 0;
    }

    private String createToken(Map<String, Object> claims, String subject) {
        long now = System.currentTimeMillis();
        return Jwts.builder()
                .setClaims(claims)
                .setSubject(subject)
                .setIssuedAt(new Date(now))
                .setExpiration(new Date(now + jwtExpiration))
                .signWith(getSigningKey(), SignatureAlgorithm.HS512)
                .compact();
    }

    public Boolean validateToken(String token, UserDetails userDetails) {
        final String username = extractUsername(token);
        // Tokens issued before versions existed carry none and count as 0.
        Integer version = extractClaim(token, claims -> claims.get("ver", Integer.class));
        return username.equals(userDetails.getUsername())
                && !isTokenExpired(token)
                && userDetails.isEnabled()
                && (version == null ? 0 : version) == tokenVersion(userDetails);
    }
}