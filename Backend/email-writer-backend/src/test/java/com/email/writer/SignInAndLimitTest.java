package com.email.writer;

import com.email.writer.security.JwtUtil;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.client.RestTemplate;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

import static org.springframework.test.web.client.match.MockRestRequestMatchers.anything;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=${TEST_DB_URL:jdbc:postgresql://localhost:5432/emailwriter_test}",
        "spring.datasource.username=${TEST_DB_USERNAME:emailwriter}",
        "spring.datasource.password=${TEST_DB_PASSWORD:emailwriter}",
        "gemini.api.url=http://gemini.test",
        "gemini.api.endpoint=/generate",
        "gemini.api.key=test-key",
        "jwt.secret=test-only-jwt-secret-that-is-long-enough-for-hs512-signing-0123456789",
        "app.limits.gemini-per-day=3"
})
@AutoConfigureMockMvc
class SignInAndLimitTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private RestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;

    private final String address = randomAddress();

    @BeforeEach
    void forgetEarlierRequests() {
        jdbc.execute("DO $$ BEGIN IF to_regclass('rate_limit_hits') IS NOT NULL THEN DELETE FROM rate_limit_hits; END IF; END $$");
    }

    @Test
    void switchedOffAccountCannotKeepUsingItsSignIn() throws Exception {
        Account account = register();
        jdbc.update("UPDATE users SET is_active = false WHERE username = ?", account.name);

        history(account.token).andExpect(status().isUnauthorized());
    }

    @Test
    void touchingSomeoneElsesReplyIsForbiddenNotSignedOut() throws Exception {
        Account owner = register();
        String saved = mvc.perform(json(post("/api/v1/replies/save"), Map.of(
                        "emailSubject", "Hi", "emailContent", "text", "replyText", "Hello"))
                        .header("Authorization", "Bearer " + owner.token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        long id = mapper.readTree(saved).get("id").asLong();

        mvc.perform(delete("/api/v1/replies/" + id)
                        .header("Authorization", "Bearer " + register().token))
                .andExpect(status().isForbidden());
    }

    @Test
    void signingOutEndsTheOldSignInAndANewOneWorks() throws Exception {
        Account account = register();

        mvc.perform(post("/api/v1/auth/logout").header("Authorization", "Bearer " + account.token))
                .andExpect(status().isOk());
        history(account.token).andExpect(status().isUnauthorized());

        String body = login(account.name, "secret123")
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        history(mapper.readTree(body).get("token").asText()).andExpect(status().isOk());
    }

    @Test
    void signingOutNeedsASignIn() throws Exception {
        mvc.perform(post("/api/v1/auth/logout")).andExpect(status().isUnauthorized());
    }

    @Test
    void passwordGuessingIsStopped() throws Exception {
        Account account = register();
        for (int i = 0; i < 5; i++) {
            login(account.name, "wrong-password").andExpect(status().isBadRequest());
        }

        login(account.name, "secret123").andExpect(status().isTooManyRequests());
    }

    @Test
    void oneAddressCannotKeepMakingAccounts() throws Exception {
        for (int i = 0; i < 5; i++) {
            register();
        }

        signUp("u" + UUID.randomUUID().toString().substring(0, 12))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void newAccountsDoNotBuyMoreThanTheAppWideAllowance() throws Exception {
        MockRestServiceServer gemini = MockRestServiceServer.createServer(restTemplate);
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withSuccess(
                mapper.writeValueAsString(Map.of("candidates", java.util.List.of(Map.of("content", Map.of("parts",
                        java.util.List.of(Map.of("text", "REPLY 1: a\nREPLY 2: b\nREPLY 3: c"))))))),
                MediaType.APPLICATION_JSON));

        for (int i = 0; i < 3; i++) {
            generate(register().token).andExpect(status().isOk());
        }

        generate(register().token).andExpect(status().isTooManyRequests());
    }

    @Test
    void shortSecretStopsTheAppAtStartup() {
        new ApplicationContextRunner()
                .withBean(JwtUtil.class)
                .withPropertyValues("jwt.secret=too-short", "jwt.expiration=1000")
                .run(context -> org.assertj.core.api.Assertions.assertThat(context).hasFailed());
    }

    /* ── Helpers ─────────────────────────────────────────────────────── */

    private record Account(String name, String token) {
    }

    private Account register() throws Exception {
        String name = "u" + UUID.randomUUID().toString().substring(0, 12);
        String body = signUp(name).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return new Account(name, mapper.readTree(body).get("token").asText());
    }

    private ResultActions signUp(String name) throws Exception {
        return mvc.perform(json(post("/api/v1/auth/register"),
                Map.of("username", name, "email", name + "@example.com", "password", "secret123")));
    }

    private ResultActions login(String name, String password) throws Exception {
        return mvc.perform(json(post("/api/v1/auth/login"), Map.of("username", name, "password", password)));
    }

    private ResultActions history(String token) throws Exception {
        return mvc.perform(get("/api/v1/replies/history").header("Authorization", "Bearer " + token));
    }

    private ResultActions generate(String token) throws Exception {
        return mvc.perform(json(post("/api/v1/email/generate"), Map.of("subject", "Hi", "emailContent", "Can we meet?"))
                .header("Authorization", "Bearer " + token));
    }

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return request.contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(body))
                .with(r -> {
                    r.setRemoteAddr(address);
                    return r;
                });
    }

    private static String randomAddress() {
        ThreadLocalRandom random = ThreadLocalRandom.current();
        return "10." + random.nextInt(256) + "." + random.nextInt(256) + "." + random.nextInt(256);
    }
}
