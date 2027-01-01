package com.email.writer;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class RefreshTokenTest {

    private static final String COOKIE = "answermark_refresh";
    private static final long WEEK_SECONDS = 7 * 24 * 60 * 60;

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private JdbcTemplate jdbc;

    @BeforeEach
    void forgetEarlierRequests() {
        jdbc.execute("DELETE FROM rate_limit_hits");
    }

    @Test
    void signingInGivesAQuarterHourTokenAndAWeekLongCookieThatScriptsCannotRead() throws Exception {
        Account account = register();

        MvcResult result = login(account.name, null).andExpect(status().isOk()).andReturn();

        JsonNode body = body(result);
        JsonNode claims = mapper.readTree(Base64.getUrlDecoder().decode(body.get("token").asString().split("\\.")[1]));
        assertThat(claims.get("exp").asLong() - claims.get("iat").asLong()).isEqualTo(15 * 60);
        String cookie = result.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(cookie).startsWith(COOKIE + "=").contains("HttpOnly", "Secure", "SameSite=Strict",
                "Path=/api/v1/auth", "Max-Age=" + WEEK_SECONDS).doesNotContain("Domain=");
        assertThat(body.get("refreshExpiresAt").asLong())
                .isBetween(System.currentTimeMillis() + (WEEK_SECONDS - 60) * 1000,
                        System.currentTimeMillis() + WEEK_SECONDS * 1000);
        // The refresh token is only ever in the cookie.
        assertThat(result.getResponse().getContentAsString()).doesNotContain(value(result));
    }

    @Test
    void onlyAHashOfTheRefreshTokenIsStored() throws Exception {
        Account account = register();

        List<String> stored = jdbc.queryForList("SELECT token_hash FROM refresh_tokens WHERE user_id = "
                + "(SELECT id FROM users WHERE username = ?)", String.class, account.name);

        assertThat(stored).hasSize(1);
        assertThat(stored.getFirst()).hasSize(64).isNotEqualTo(account.cookie.getValue());
    }

    @Test
    void theCookieBuysANewTokenAndANewCookie() throws Exception {
        Account account = register();

        MvcResult renewed = refresh(account.cookie).andExpect(status().isOk()).andReturn();

        history(body(renewed).get("token").asString()).andExpect(status().isOk());
        assertThat(body(renewed).get("username").asString()).isEqualTo(account.name);
        assertThat(value(renewed)).isNotBlank().isNotEqualTo(account.cookie.getValue());
        refresh(new Cookie(COOKIE, value(renewed))).andExpect(status().isOk());
    }

    @Test
    void noCookieOrAMadeUpOneIsRefused() throws Exception {
        mvc.perform(post("/api/v1/auth/refresh")).andExpect(status().isUnauthorized());
        refresh(new Cookie(COOKIE, "made-up")).andExpect(status().isUnauthorized());
    }

    @Test
    void aWeekWithoutUseEndsTheSignIn() throws Exception {
        Account account = register();
        jdbc.update("UPDATE refresh_tokens SET expires_at = ? WHERE user_id = "
                + "(SELECT id FROM users WHERE username = ?)", System.currentTimeMillis() - 1, account.name);

        refresh(account.cookie).andExpect(status().isUnauthorized());
    }

    /** Two tabs opening at once, or a reload before the answer arrived, send the same cookie twice. */
    @Test
    void theSameCookieSentAgainStraightAwayStillWorks() throws Exception {
        Account account = register();
        MvcResult first = refresh(account.cookie).andExpect(status().isOk()).andReturn();

        MvcResult second = refresh(account.cookie).andExpect(status().isOk()).andReturn();

        refresh(new Cookie(COOKIE, value(first))).andExpect(status().isOk());
        refresh(new Cookie(COOKIE, value(second))).andExpect(status().isOk());
    }

    @Test
    void renewalsThatArriveTogetherAllSucceed() throws Exception {
        Account account = register();
        CountDownLatch go = new CountDownLatch(1);
        Callable<Integer> renew = () -> {
            go.await();
            return refresh(account.cookie).andReturn().getResponse().getStatus();
        };
        try (var pool = Executors.newFixedThreadPool(6)) {
            List<Future<Integer>> answers = new ArrayList<>();
            for (int i = 0; i < 6; i++) {
                answers.add(pool.submit(renew));
            }
            go.countDown();
            for (Future<Integer> answer : answers) {
                assertThat(answer.get()).isEqualTo(200);
            }
        }
    }

    /** A copied cookie: once it is used again later, nobody holding that sign-in is let in. */
    @Test
    void anOldCookieUsedAgainLaterEndsThatSignInButNotTheOthers() throws Exception {
        Account account = register();
        Cookie otherDevice = cookie(login(account.name, null).andReturn());
        Cookie newest = cookie(refresh(account.cookie).andExpect(status().isOk()).andReturn());
        jdbc.update("UPDATE refresh_tokens SET rotated_at = rotated_at - 60000 WHERE rotated_at IS NOT NULL");

        refresh(account.cookie).andExpect(status().isUnauthorized());

        refresh(newest).andExpect(status().isUnauthorized());
        refresh(otherDevice).andExpect(status().isOk());
    }

    /** The copied cookie comes back at the very moment the real browser renews: neither keeps a way in. */
    @Test
    void anOldCookieReplayedDuringARenewalLeavesNoTokenBehind() throws Exception {
        for (int attempt = 0; attempt < 10; attempt++) {
            forgetEarlierRequests(); // ten sign-ups in a row would meet the sign-up limit
            Account account = register();
            Cookie newest = cookie(refresh(account.cookie).andExpect(status().isOk()).andReturn());
            jdbc.update("UPDATE refresh_tokens SET rotated_at = rotated_at - 60000 WHERE rotated_at IS NOT NULL");
            CountDownLatch go = new CountDownLatch(1);
            try (var pool = Executors.newFixedThreadPool(2)) {
                Future<Integer> replay = pool.submit(() -> {
                    go.await();
                    return refresh(account.cookie).andReturn().getResponse().getStatus();
                });
                Future<Integer> real = pool.submit(() -> {
                    go.await();
                    return refresh(newest).andReturn().getResponse().getStatus();
                });
                go.countDown();
                assertThat(replay.get()).isEqualTo(401);
                assertThat(real.get()).isIn(200, 401);
            }

            assertThat(jdbc.queryForObject("SELECT count(*) FROM refresh_tokens WHERE user_id = "
                    + "(SELECT id FROM users WHERE username = ?)", Integer.class, account.name)).isZero();
        }
    }

    @Test
    void signingOutEndsEveryRefreshTokenAndClearsTheCookie() throws Exception {
        Account account = register();
        Cookie otherDevice = cookie(login(account.name, null).andReturn());

        mvc.perform(post("/api/v1/auth/logout").header("Authorization", "Bearer " + account.token)
                        .cookie(account.cookie))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.SET_COOKIE,
                        org.hamcrest.Matchers.allOf(org.hamcrest.Matchers.startsWith(COOKIE + "=;"),
                                org.hamcrest.Matchers.containsString("Max-Age=0"))));

        refresh(account.cookie).andExpect(status().isUnauthorized());
        refresh(otherDevice).andExpect(status().isUnauthorized());
    }

    /** The quarter hour has usually run out by the time somebody comes back to sign out. */
    @Test
    void signingOutWorksWithOnlyTheCookie() throws Exception {
        Account account = register();

        mvc.perform(post("/api/v1/auth/logout").header("Authorization", "Bearer expired.or.broken")
                        .cookie(account.cookie))
                .andExpect(status().isOk());

        history(account.token).andExpect(status().isUnauthorized());
        refresh(account.cookie).andExpect(status().isUnauthorized());
    }

    @Test
    void aSwitchedOffAccountCannotRenew() throws Exception {
        Account account = register();
        jdbc.update("UPDATE users SET is_active = false WHERE username = ?", account.name);

        refresh(account.cookie).andExpect(status().isUnauthorized());
    }

    @Test
    void signingInAgainInTheSameBrowserEndsTheSignInItReplaces() throws Exception {
        Account account = register();

        Cookie replacement = cookie(login(account.name, account.cookie).andReturn());

        refresh(account.cookie).andExpect(status().isUnauthorized());
        refresh(replacement).andExpect(status().isOk());
    }

    @Test
    void theWebsiteMaySendItsCookie() throws Exception {
        mvc.perform(options("/api/v1/auth/refresh")
                        .header("Origin", "http://localhost:3000")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:3000"))
                .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
    }

    /** Other addresses under the same domain count as the same site, so their forms carry the cookie. */
    @Test
    void anotherWebsiteCannotUseTheCookie() throws Exception {
        Account account = register();

        mvc.perform(post("/api/v1/auth/logout").header("Origin", "https://other.example").cookie(account.cookie))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/refresh").header("Origin", "https://other.example").cookie(account.cookie))
                .andExpect(status().isForbidden());

        refresh(account.cookie).andExpect(status().isOk());
    }

    private Account register() throws Exception {
        String name = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
        MvcResult result = mvc.perform(json(post("/api/v1/auth/register"),
                        Map.of("username", name, "email", name + "@example.com", "password", "secret123")))
                .andExpect(status().isOk())
                .andReturn();
        return new Account(name, body(result).get("token").asString(), cookie(result));
    }

    private ResultActions login(String name, Cookie already) throws Exception {
        var request = json(post("/api/v1/auth/login"), Map.of("username", name, "password", "secret123"));
        return mvc.perform(already == null ? request : request.cookie(already));
    }

    private ResultActions refresh(Cookie cookie) throws Exception {
        return mvc.perform(post("/api/v1/auth/refresh").cookie(cookie));
    }

    private ResultActions history(String token) throws Exception {
        return mvc.perform(get("/api/v1/replies/history").header("Authorization", "Bearer " + token));
    }

    private JsonNode body(MvcResult result) throws Exception {
        return mapper.readTree(result.getResponse().getContentAsString());
    }

    private static String value(MvcResult result) {
        String header = result.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(header).isNotNull().startsWith(COOKIE + "=");
        return header.substring(COOKIE.length() + 1, header.indexOf(';'));
    }

    private static Cookie cookie(MvcResult result) {
        return new Cookie(COOKIE, value(result));
    }

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
    }

    private record Account(String name, String token, Cookie cookie) {
    }
}
