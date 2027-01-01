package com.email.writer;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.http.client.MockClientHttpRequest;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.ResponseCreator;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.client.RestTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "app.mail.brevo-key=test-brevo-key",
        "app.mail.sender=noreply@example.com",
        "app.website-url=https://site.example/"
})
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class PasswordResetTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private RestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;

    /** The mail goes out on this thread, so a test can read it as soon as the answer is back. */
    @TestBean(name = "applicationTaskExecutor")
    private TaskExecutor applicationTaskExecutor;

    static TaskExecutor applicationTaskExecutor() {
        return new SyncTaskExecutor();
    }

    private final String address = randomAddress();
    private final List<JsonNode> mails = new ArrayList<>();

    @BeforeEach
    void startClean() {
        forgetEarlierRequests();
        brevoAnswers(withSuccess("{}", MediaType.APPLICATION_JSON));
    }

    @Test
    void knownAndUnknownAddressesGetTheSameAnswerButOnlyOneGetsMail() throws Exception {
        Account account = register();

        String known = forgot(account.email).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String unknown = forgot("nobody-" + account.email).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        assertThat(unknown).isEqualTo(known);
        assertThat(mails).hasSize(1);
        assertThat(mails.getFirst().get("to").get(0).get("email").asString()).isEqualTo(account.email);
        assertThat(mails.getFirst().get("textContent").asString())
                .contains(account.name, "https://site.example/#reset=");
    }

    @Test
    void theLinkSetsANewPasswordOnceAndEndsOldSignIns() throws Exception {
        Account account = register();
        String token = askForLink(account.email);

        reset(token, "brand-new-pass").andExpect(status().isOk());

        history(account.token).andExpect(status().isUnauthorized());
        login(account.name, "secret123").andExpect(status().isBadRequest());
        login(account.name, "brand-new-pass").andExpect(status().isOk());
        reset(token, "another-pass").andExpect(status().isBadRequest());
        login(account.name, "brand-new-pass").andExpect(status().isOk());
    }

    @Test
    void theTokenItselfIsNotStored() throws Exception {
        String token = askForLink(register().email);

        assertThat(jdbc.queryForList("SELECT token_hash FROM password_resets", String.class))
                .isNotEmpty().doesNotContain(token);
    }

    @Test
    void anExpiredLinkDoesNothing() throws Exception {
        Account account = register();
        String token = askForLink(account.email);
        jdbc.update("UPDATE password_resets SET expires_at = ?", System.currentTimeMillis() - 1);

        reset(token, "brand-new-pass").andExpect(status().isBadRequest());

        login(account.name, "secret123").andExpect(status().isOk());
    }

    @Test
    void aNewerLinkReplacesTheOlderOne() throws Exception {
        Account account = register();
        String older = askForLink(account.email);
        forgetEarlierRequests();
        String newer = askForLink(account.email);

        reset(older, "brand-new-pass").andExpect(status().isBadRequest());
        reset(newer, "brand-new-pass").andExpect(status().isOk());
    }

    @Test
    void aRefusedPasswordDoesNotUseUpTheLink() throws Exception {
        String token = askForLink(register().email);

        reset(token, "short").andExpect(status().isBadRequest());

        reset(token, "long-enough").andExpect(status().isOk());
    }

    @Test
    void theAddressMatchesInAnyCase() throws Exception {
        Account account = register();

        forgot(account.email.toUpperCase()).andExpect(status().isOk());

        assertThat(mails).hasSize(1);
    }

    @Test
    void oneInboxIsNotFloodedAndTheAnswerDoesNotChange() throws Exception {
        Account account = register();

        forgot(account.email).andExpect(status().isOk());
        forgot(account.email).andExpect(status().isOk());

        assertThat(mails).hasSize(1);
    }

    @Test
    void oneAddressCannotKeepAsking() throws Exception {
        for (int i = 0; i < 5; i++) {
            forgot("nobody" + i + "@example.com").andExpect(status().isOk());
        }

        forgot("nobody@example.com").andExpect(status().isTooManyRequests());
    }

    @Test
    void aMailThatFailsLooksTheSameFromOutside() throws Exception {
        Account account = register();
        brevoAnswers(withServerError());

        forgot(account.email).andExpect(status().isOk());
    }

    @Test
    void signingUpWithATakenAddressDoesNotSayItIsTaken() throws Exception {
        Account account = register();

        String body = signUp("u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11), account.email)
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString();

        assertThat(body).contains("couldn't create an account").doesNotContain("already exists");
    }

    @Test
    void aUsernameCannotCarryASentenceOrALink() throws Exception {
        for (String name : List.of("Locked, go to evil.example", "evil.example", "two words", "line\nbreak")) {
            forgetEarlierRequests();
            signUp(name, "t" + UUID.randomUUID() + "@example.com").andExpect(status().isBadRequest());
        }
    }

    @Test
    void aStoredNameThatIsNotAUsernameStaysOutOfTheMail() throws Exception {
        Account account = register();
        String planted = "Go to evil.example " + account.name;
        jdbc.update("UPDATE users SET username = ? WHERE username = ?", planted, account.name);

        forgot(account.email).andExpect(status().isOk());

        assertThat(mails.getFirst().get("textContent").asString())
                .doesNotContain("evil.example", "username is")
                .contains("https://site.example/#reset=");
    }

    @Test
    void someoneElseAskingCannotUseUpTheOwnersRequests() throws Exception {
        Account account = register();
        for (int i = 0; i < 4; i++) {
            forgotFrom("203.0.113.7", account.email).andExpect(status().isOk());
            aMinutePasses();
        }
        assertThat(mails).hasSize(3); // the stranger's own allowance for this inbox

        forgot(account.email).andExpect(status().isOk());

        assertThat(mails).hasSize(4);
    }

    @Test
    void aMailThatFailsKeepsTheEarlierLinkAndUsesUpNoTry(CapturedOutput log) throws Exception {
        Account account = register();
        String earlier = askForLink(account.email);
        aMinutePasses();
        brevoAnswers(withServerError());
        for (int i = 0; i < 3; i++) {
            forgot(account.email).andExpect(status().isOk());
        }
        assertThat(log.getAll()).contains("the mail service answered 500").doesNotContain(account.email);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM rate_limit_hits WHERE bucket LIKE 'forgot-mail%'",
                Integer.class)).isEqualTo(2); // the one mail that did go

        reset(earlier, "brand-new-pass").andExpect(status().isOk());
    }

    @Test
    void aMailThatGetsNoAnswerInTimeStillHasAWorkingLink() throws Exception {
        Account account = register();
        brevoAnswers(withException(new SocketTimeoutException("Read timed out")));

        String link = askForLink(account.email);

        reset(link, "brand-new-pass").andExpect(status().isOk());
    }

    /* ── Helpers ─────────────────────────────────────────────────────── */

    private record Account(String name, String email, String token) {
    }

    private void forgetEarlierRequests() {
        jdbc.execute("DELETE FROM rate_limit_hits");
    }

    private void brevoAnswers(ResponseCreator answer) {
        MockRestServiceServer brevo = MockRestServiceServer.createServer(restTemplate);
        brevo.expect(ExpectedCount.manyTimes(), requestTo("https://api.brevo.com/v3/smtp/email"))
                .andExpect(header("api-key", "test-brevo-key"))
                .andExpect(request -> mails.add(mapper.readTree(((MockClientHttpRequest) request).getBodyAsString())))
                .andRespond(answer);
    }

    private String askForLink(String email) throws Exception {
        forgot(email).andExpect(status().isOk());
        Matcher link = Pattern.compile("#reset=([A-Za-z0-9_-]+)")
                .matcher(mails.getLast().get("textContent").asString());
        assertThat(link.find()).isTrue();
        return link.group(1);
    }

    @Test
    void aNewPasswordEndsTheSignInsThatCouldRenewThemselves() throws Exception {
        String name = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
        String cookie = signUp(name, name + "@example.com").andExpect(status().isOk())
                .andReturn().getResponse().getHeader("Set-Cookie");
        assertThat(cookie).startsWith("answermark_refresh=");
        Cookie before = new Cookie("answermark_refresh",
                cookie.substring("answermark_refresh=".length(), cookie.indexOf(';')));
        String link = askForLink(name + "@example.com");

        reset(link, "brand-new-pass").andExpect(status().isOk());

        mvc.perform(post("/api/v1/auth/refresh").cookie(before)).andExpect(status().isUnauthorized());
    }

    private Account register() throws Exception {
        String name = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
        String body = signUp(name, name + "@example.com").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return new Account(name, name + "@example.com", mapper.readTree(body).get("token").asString());
    }

    private ResultActions signUp(String name, String email) throws Exception {
        return mvc.perform(json(post("/api/v1/auth/register"),
                Map.of("username", name, "email", email, "password", "secret123")));
    }

    private ResultActions login(String name, String password) throws Exception {
        return mvc.perform(json(post("/api/v1/auth/login"), Map.of("username", name, "password", password)));
    }

    private ResultActions forgot(String email) throws Exception {
        return mvc.perform(json(post("/api/v1/auth/password/forgot"), Map.of("email", email)));
    }

    private ResultActions forgotFrom(String from, String email) throws Exception {
        return mvc.perform(post("/api/v1/auth/password/forgot").contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("email", email)))
                .with(r -> {
                    r.setRemoteAddr(from);
                    return r;
                }));
    }

    private void aMinutePasses() {
        jdbc.execute("UPDATE rate_limit_hits SET at_millis = at_millis - 61000");
    }

    private ResultActions reset(String token, String password) throws Exception {
        return mvc.perform(json(post("/api/v1/auth/password/reset"), Map.of("token", token, "password", password)));
    }

    private ResultActions history(String token) throws Exception {
        return mvc.perform(get("/api/v1/replies/history").header("Authorization", "Bearer " + token));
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
