package com.email.writer;

import com.email.writer.service.GuestTrialService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.RestTemplate;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Trying the app without an account, and the limits that keep that from draining the AI. */
@SpringBootTest(properties = {"app.limits.guest-per-day=8", "app.limits.gemini-per-day=20"})
@AutoConfigureMockMvc
class GuestTrialTest {

    private static final String EMAIL = "Can you move our demo to Friday?";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private RestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private GuestTrialService trials;

    private MockRestServiceServer gemini;

    @BeforeEach
    void startFresh() {
        jdbc.execute("DELETE FROM rate_limit_hits");
        jdbc.execute("DELETE FROM guest_visitors");
        gemini = MockRestServiceServer.createServer(restTemplate);
    }

    @Test
    void aVisitorGetsTwoTriesAndThenIsAskedToSignIn() throws Exception {
        modelAnswers(2);

        MockHttpServletResponse first = asks(null, "203.0.113.1");
        Cookie cookie = first.getCookie("guest_id");
        MockHttpServletResponse second = asks(cookie, "203.0.113.1");
        MockHttpServletResponse third = asks(cookie, "203.0.113.1");

        assertThat(first.getStatus()).isEqualTo(200);
        assertThat(field(first, "summary")).isEqualTo("A demo.");
        assertThat(field(first, "triesLeft")).isEqualTo("1");
        assertThat(field(second, "triesLeft")).isEqualTo("0");
        assertThat(third.getStatus()).isEqualTo(429);
        assertThat(field(third, "error")).isEqualTo("guest_limit");
        assertThat(first.getHeader("Set-Cookie")).contains("HttpOnly", "SameSite=Lax", "Path=/api/v1/guest");
        gemini.verify(); // the refused request never reached the model
    }

    @Test
    void threeRepliesAreATryToo() throws Exception {
        gemini.expect(ExpectedCount.times(2), method(HttpMethod.POST)).andRespond(withSuccess(
                modelText("SUMMARY: A demo.\n\nREPLY 1: One.\n\nREPLY 2: Two.\n\nREPLY 3: Three."),
                MediaType.APPLICATION_JSON));

        MockHttpServletResponse first = send("/api/v1/guest/generate", EMAIL, null, "203.0.113.2");
        Cookie cookie = first.getCookie("guest_id");
        MockHttpServletResponse second = send("/api/v1/guest/regenerate", EMAIL, cookie, "203.0.113.2");

        assertThat(first.getStatus()).isEqualTo(200);
        assertThat(field(second, "triesLeft")).isEqualTo("0");
        assertThat(asks(cookie, "203.0.113.2").getStatus()).isEqualTo(429);
    }

    @Test
    void throwingTheCookieAwayStopsAtFiveADayFromOneAddress() throws Exception {
        modelAnswers(6);
        for (int i = 0; i < 5; i++) {
            assertThat(asks(null, "203.0.113.3").getStatus()).isEqualTo(200);
        }

        MockHttpServletResponse sixth = asks(null, "203.0.113.3");

        assertThat(sixth.getStatus()).isEqualTo(429);
        assertThat(field(sixth, "message")).contains("your network");
        assertThat(asks(null, "203.0.113.4").getStatus()).isEqualTo(200);
    }

    @Test
    void addressesOfOneIpv6ConnectionAreCountedTogether() throws Exception {
        modelAnswers(6);
        for (int i = 1; i <= 5; i++) {
            assertThat(asks(null, "2001:db8:1:2::" + i).getStatus()).isEqualTo(200);
        }

        assertThat(asks(null, "2001:db8:1:2:aaaa:bbbb:cccc:dddd").getStatus()).isEqualTo(429);
        assertThat(asks(null, "2001:db8:1:3::1").getStatus()).isEqualTo(200);
    }

    @Test
    void allVisitorsShareADailyTotalAndARefusalUsesNothingUp() throws Exception {
        modelAnswers(8);
        for (int i = 0; i < 8; i++) {
            assertThat(asks(null, "198.51.100." + i).getStatus()).isEqualTo(200);
        }
        int counted = count("SELECT count(*) FROM rate_limit_hits");

        MockHttpServletResponse ninth = asks(null, "198.51.100.200");

        assertThat(ninth.getStatus()).isEqualTo(429);
        assertThat(field(ninth, "error")).isEqualTo("guest_limit");
        assertThat(count("SELECT count(*) FROM rate_limit_hits")).isEqualTo(counted);
        assertThat(count("SELECT count(*) FROM guest_visitors")).isEqualTo(8);
    }

    @Test
    void visitorsCountTowardTheAppsOwnTotalAndSigningInIsNotOfferedOnceItIsFull() throws Exception {
        modelAnswers(1);
        asks(null, "203.0.113.5");
        assertThat(count("SELECT count(*) FROM rate_limit_hits WHERE bucket = 'generate-all'")).isEqualTo(1);
        for (int i = 0; i < 19; i++) {
            jdbc.update("INSERT INTO rate_limit_hits (bucket, at_millis) VALUES ('generate-all', ?)",
                    System.currentTimeMillis() - 120_000);
        }

        MockHttpServletResponse refused = asks(null, "203.0.113.6");

        assertThat(refused.getStatus()).isEqualTo(429);
        assertThat(field(refused, "error")).isEqualTo("rate_limit_exceeded");
        gemini.verify();
    }

    @Test
    void anAnswerThatNeverCameDoesNotCostTheVisitorATry() throws Exception {
        String id = trials.newId();
        Cookie cookie = new Cookie("guest_id", id);
        gemini.expect(method(HttpMethod.POST)).andRespond(withServerError());
        modelAnswers(2);

        assertThat(asks(cookie, "203.0.113.7").getStatus()).isEqualTo(503);

        assertThat(asks(cookie, "203.0.113.7").getStatus()).isEqualTo(200);
        assertThat(asks(cookie, "203.0.113.7").getStatus()).isEqualTo(200);
        assertThat(count("SELECT count(*) FROM rate_limit_hits WHERE bucket = 'guest-all'")).isEqualTo(3);
    }

    @Test
    void anEmailThatIsRefusedAsTooLongUsesNoTry() throws Exception {
        MockHttpServletResponse refused = send("/api/v1/guest/asks", "x".repeat(2001), null, "203.0.113.8");

        assertThat(refused.getStatus()).isEqualTo(400);
        assertThat(count("SELECT count(*) FROM guest_visitors")).isZero();
        assertThat(count("SELECT count(*) FROM rate_limit_hits")).isZero();
    }

    @Test
    void neitherTheAddressNorTheCookieIsStoredAsWritten() throws Exception {
        modelAnswers(1);

        String id = asks(null, "203.0.113.9").getCookie("guest_id").getValue();

        assertThat(jdbc.queryForList("SELECT bucket FROM rate_limit_hits", String.class))
                .noneMatch(bucket -> bucket.contains("203.0.113.9"));
        assertThat(jdbc.queryForList("SELECT visitor_hash FROM guest_visitors", String.class))
                .hasSize(1).doesNotContain(id);
    }

    @Test
    void requestsAtTheSameMomentCannotTakeMoreThanTwoTries() throws Exception {
        String id = trials.newId();
        try (var pool = Executors.newFixedThreadPool(8)) {
            List<java.util.concurrent.Callable<GuestTrialService.Outcome>> calls = IntStream.range(0, 8)
                    .<java.util.concurrent.Callable<GuestTrialService.Outcome>>mapToObj(
                            i -> () -> trials.tryStart(id, "192.0.2." + i))
                    .toList();

            long given = 0;
            for (var future : pool.invokeAll(calls)) {
                if (future.get().refusal() == null) given++;
            }

            assertThat(given).isEqualTo(2);
        }
    }

    @Test
    void theSignedInEndpointsStillNeedASignIn() throws Exception {
        assertThat(send("/api/v1/email/asks", EMAIL, null, "203.0.113.10").getStatus()).isEqualTo(401);
        assertThat(send("/api/v1/replies/save", EMAIL, null, "203.0.113.10").getStatus()).isEqualTo(401);
    }

    private MockHttpServletResponse asks(Cookie cookie, String address) throws Exception {
        return send("/api/v1/guest/asks", EMAIL, cookie, address);
    }

    private MockHttpServletResponse send(String path, String email, Cookie cookie, String address) throws Exception {
        var request = post(path).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(Map.of("subject", UUID.randomUUID().toString(), "emailContent", email)))
                .with(r -> {
                    r.setRemoteAddr(address);
                    return r;
                });
        if (cookie != null) request.cookie(cookie);
        return mvc.perform(request).andReturn().getResponse();
    }

    private void modelAnswers(int times) {
        gemini.expect(ExpectedCount.between(0, times), method(HttpMethod.POST)).andRespond(withSuccess(
                modelText(mapper.writeValueAsString(Map.of("summary", "A demo.", "asks", List.of()))),
                MediaType.APPLICATION_JSON));
    }

    private String modelText(String text) {
        return mapper.writeValueAsString(Map.of("candidates", List.of(Map.of(
                "finishReason", "STOP", "content", Map.of("parts", List.of(Map.of("text", text)))))));
    }

    private String field(MockHttpServletResponse response, String name) throws Exception {
        return mapper.readTree(response.getContentAsString()).get(name).asString();
    }

    private int count(String sql) {
        return jdbc.queryForObject(sql, Integer.class);
    }
}
