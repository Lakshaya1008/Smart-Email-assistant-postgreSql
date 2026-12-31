package com.email.writer;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The address the limits count. Behind Cloudflare and Render the header reads "what the caller sent,
 * the visitor, Cloudflare, Render". Only a real server applies it, so this one listens on a port.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class VisitorAddressTest {

    @Value("${local.server.port}") private int port;
    @Autowired private JdbcTemplate jdbc;

    @BeforeEach
    void forgetEarlierRequests() {
        jdbc.execute("DELETE FROM rate_limit_hits");
    }

    @Test
    void theVisitorIsCountedNotTheCloudflareNodeInFront() throws Exception {
        assertThat(countedFor("203.0.113.9, 162.158.1.1")).isEqualTo("203.0.113.9");
    }

    @Test
    void anIpv6VisitorBehindCloudflareAndAPrivateHopIsCounted() throws Exception {
        assertThat(countedFor("2001:db8::7, 2606:4700::1, 10.0.0.5")).isEqualTo("2001:db8::7");
    }

    @Test
    void anAddressTheCallerWroteThemselvesIsIgnored() throws Exception {
        assertThat(countedFor("198.51.100.77, 203.0.113.9, 162.158.1.1, 10.0.0.5")).isEqualTo("203.0.113.9");
    }

    @Test
    void aCloudflareWorkerCannotNameAnotherAddress() throws Exception {
        assertThat(countedFor("198.51.100.77, 2a06:98c0:3600::103, 162.158.1.1"))
                .isEqualTo("2a06:98c0:3600::103");
    }

    /** Tries to sign in with this forwarding header and returns the address the try was counted under. */
    private String countedFor(String forwardedFor) throws Exception {
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/auth/login"))
                .header("Content-Type", "application/json")
                .header("X-Forwarded-For", forwardedFor)
                .POST(HttpRequest.BodyPublishers.ofString("{\"username\":\"nobody\",\"password\":\"wrong-pass\"}"))
                .build();
        try (HttpClient client = HttpClient.newHttpClient()) {
            client.send(request, HttpResponse.BodyHandlers.discarding());
        }
        return jdbc.queryForObject("SELECT substring(bucket FROM 17) FROM rate_limit_hits "
                + "WHERE bucket LIKE 'sign-in-address:%'", String.class);
    }
}
