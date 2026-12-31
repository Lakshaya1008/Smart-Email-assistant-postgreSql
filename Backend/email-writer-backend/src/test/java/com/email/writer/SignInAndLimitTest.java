package com.email.writer;

import com.email.writer.security.JwtUtil;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.anything;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "app.limits.gemini-per-day=3")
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
        history(mapper.readTree(body).get("token").asString()).andExpect(status().isOk());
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
    void theEmailSignsInAsWellAsTheUsernameWhateverItsCapitals() throws Exception {
        Account account = register();

        for (String typed : new String[]{account.name + "@example.com", account.name.toUpperCase() + "@Example.COM"}) {
            String body = login(typed, "secret123")
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            assertThat(mapper.readTree(body).get("username").asString()).isEqualTo(account.name);
        }
    }

    @Test
    void theEmailDoesNotGiveASecondSetOfTries() throws Exception {
        Account account = register();
        String email = account.name + "@example.com";
        for (int i = 0; i < 3; i++) {
            login(account.name, "wrong-password").andExpect(status().isBadRequest());
        }
        for (int i = 0; i < 2; i++) {
            login(email, "wrong-password").andExpect(status().isBadRequest());
        }

        login(email, "secret123").andExpect(status().isTooManyRequests());
        login(account.name, "secret123").andExpect(status().isTooManyRequests());
    }

    @Test
    void aFailedSignInDoesNotSayWhetherTheAccountExists() throws Exception {
        Account account = register();

        String known = login(account.name + "@example.com", "wrong-password")
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString();
        String unknown = login("nobody-" + account.name + "@example.com", "wrong-password")
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString();

        assertThat(unknown).isEqualTo(known);
    }

    /** Sign-up tells capitals apart in an address, so one inbox can hold two accounts. */
    @Test
    void twoAccountsOnOneAddressEachSignInWithTheirOwnPassword() throws Exception {
        Account first = register();
        String email = first.name + "@example.com";
        String second = first.name + "b";
        signUp(second, email.toUpperCase(), "other-secret").andExpect(status().isOk());

        for (String[] owner : new String[][]{{first.name, "secret123"}, {second, "other-secret"}}) {
            String body = login(email, owner[1])
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            assertThat(mapper.readTree(body).get("username").asString()).isEqualTo(owner[0]);
        }
    }

    /** Names were once unrestricted, so one account's name can be another's address. */
    @Test
    void anAccountNamedAfterSomeonesEmailDoesNotKeepThemOut() throws Exception {
        Account owner = register();
        String email = owner.name + "@example.com";
        String other = owner.name + "c";
        signUp(other, other + "@example.com", "other-secret").andExpect(status().isOk());
        jdbc.update("UPDATE users SET username = ? WHERE username = ?", email, other);

        for (String[] account : new String[][]{{owner.name, "secret123"}, {email, "other-secret"}}) {
            String body = login(email, account[1])
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            assertThat(mapper.readTree(body).get("username").asString()).isEqualTo(account[0]);
        }
    }

    @Test
    void oneAddressCannotKeepMakingAccounts() throws Exception {
        for (int i = 0; i < 5; i++) {
            register();
        }

        signUp("u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void newAccountsDoNotBuyMoreThanTheAppWideAllowance() throws Exception {
        MockRestServiceServer gemini = MockRestServiceServer.createServer(restTemplate);
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withSuccess(
                mapper.writeValueAsString(Map.of("candidates", java.util.List.of(Map.of("content", Map.of("parts",
                        java.util.List.of(Map.of("text", "REPLY 1: a\nREPLY 2: b\nREPLY 3: c"))), "finishReason", "STOP")))),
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
                .run(context -> assertThat(context).hasFailed());
    }

    /* ── Helpers ─────────────────────────────────────────────────────── */

    private record Account(String name, String token) {
    }

    private Account register() throws Exception {
        String name = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
        String body = signUp(name).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return new Account(name, mapper.readTree(body).get("token").asString());
    }

    private ResultActions signUp(String name) throws Exception {
        return signUp(name, name + "@example.com", "secret123");
    }

    private ResultActions signUp(String name, String email, String password) throws Exception {
        return mvc.perform(json(post("/api/v1/auth/register"),
                Map.of("username", name, "email", email, "password", password)));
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
