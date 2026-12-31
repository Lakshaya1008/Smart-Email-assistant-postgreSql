package com.email.writer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.anything;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Whole-application tests on a real PostgreSQL database. Only Gemini is faked.
 */
@SpringBootTest
@AutoConfigureMockMvc
class ApiFixesTest {

    private static final String FAILURE_MESSAGE = "Couldn't write replies, try again";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private RestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;

    private MockRestServiceServer gemini;
    private String token;

    @BeforeEach
    void registerFreshUser() throws Exception {
        gemini = MockRestServiceServer.createServer(restTemplate);
        String name = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
        String body = mvc.perform(post("/api/v1/auth/register")
                        .with(r -> {
                            r.setRemoteAddr(name); // one address per account, so the sign-up limit stays out of the way
                            return r;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("username", name,
                                "email", name + "@example.com",
                                "password", "secret123"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        token = mapper.readTree(body).get("token").asString();
    }

    /* ── Password hash ───────────────────────────────────────────────── */

    @Test
    void savedRepliesNeverCarryTheAccount() throws Exception {
        long id = saveReply("professional");
        mvc.perform(authed(put("/api/v1/replies/" + id + "/favorite"))).andExpect(status().isOk());

        for (String url : List.of("/api/v1/replies/history",
                "/api/v1/replies/search?q=hello",
                "/api/v1/replies/favorites")) {
            String body = mvc.perform(authed(get(url)))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();

            assertThat(body).as(url)
                    .contains("Hello there")
                    .doesNotContain("$2a$")
                    .doesNotContain("\"user\"")
                    .doesNotContain("password");
        }
    }

    /* ── Open test address ───────────────────────────────────────────── */

    @Test
    void strangersCannotSpendGeminiQuotaThroughTheTestAddress() throws Exception {
        gemini.expect(ExpectedCount.manyTimes(), anything())
                .andRespond(withSuccess(geminiSays("Summary: s\nReply: r"), MediaType.APPLICATION_JSON));

        mvc.perform(get("/api/v1/email/test")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/email/ping")).andExpect(status().isOk());
    }

    /* ── Filters ─────────────────────────────────────────────────────── */

    @Test
    void toneFilterReturnsOnlyThatTone() throws Exception {
        saveReply("professional");
        long casual = saveReply("casual");

        assertThat(historyIds("?tone=casual")).containsExactly(casual);
    }

    @Test
    void dateFilterCountsWholeDays() throws Exception {
        long dayBefore = saveReplyAt(LocalDateTime.of(2025, 3, 9, 23, 59, 59));
        long firstMoment = saveReplyAt(LocalDateTime.of(2025, 3, 10, 0, 0));
        long lastMoment = saveReplyAt(LocalDateTime.of(2025, 3, 10, 23, 59, 59, 999_999_000));
        long dayAfter = saveReplyAt(LocalDateTime.of(2025, 3, 11, 0, 0));

        assertThat(historyIds("?fromDate=2025-03-10&toDate=2025-03-10"))
                .containsExactly(lastMoment, firstMoment);
        assertThat(historyIds("?fromDate=2025-03-10"))
                .containsExactly(dayAfter, lastMoment, firstMoment);
        assertThat(historyIds("?toDate=2025-03-10"))
                .containsExactly(lastMoment, firstMoment, dayBefore);
        assertThat(historyIds("?tone=professional&fromDate=2025-03-11"))
                .containsExactly(dayAfter);
    }

    /* ── Gemini failures ─────────────────────────────────────────────── */

    @Test
    void geminiErrorIsReportedOnEveryGenerateAddress() throws Exception {
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withServerError());

        for (String address : List.of("generate", "regenerate", "generate-single")) {
            expectGenerationFailure(address);
        }
    }

    @Test
    void fewerThanThreeRepliesIsAFailure() throws Exception {
        gemini.expect(anything()).andRespond(withSuccess(
                geminiSays("SUMMARY: s\n\nREPLY 1: one\n\nREPLY 2: two"), MediaType.APPLICATION_JSON));

        expectGenerationFailure("generate");
    }

    @Test
    void answerWithoutAnyTextIsAFailure() throws Exception {
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withSuccess(
                "{\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}", MediaType.APPLICATION_JSON));

        expectGenerationFailure("generate");
        expectGenerationFailure("generate-single");
    }

    @Test
    void cutOffAnswerIsAFailure() throws Exception {
        // Looks complete, but Gemini says it ran out of room in the middle of the last reply.
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withSuccess(
                geminiSays("SUMMARY: s\nREPLY 1: one\nREPLY 2: two\nREPLY 3: thr\nReply: thr", "MAX_TOKENS"),
                MediaType.APPLICATION_JSON));

        for (String address : List.of("generate", "regenerate", "generate-single")) {
            expectGenerationFailure(address);
        }
    }

    @Test
    void threeRepliesAreReturnedAsWritten() throws Exception {
        gemini.expect(anything()).andRespond(withSuccess(
                geminiSays("SUMMARY: s\n\nREPLY 1: one\n\nREPLY 2: two\n\nREPLY 3: three"),
                MediaType.APPLICATION_JSON));

        mvc.perform(generate("generate"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary").value("s"))
                .andExpect(jsonPath("$.replies[0]").value("one"))
                .andExpect(jsonPath("$.replies[1]").value("two"))
                .andExpect(jsonPath("$.replies[2]").value("three"));
    }

    @Test
    void geminiRequestLeavesRoomForThinkingAndDropsRetiredSettings() throws Exception {
        gemini.expect(ExpectedCount.manyTimes(), anything())
                .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath("$.generationConfig.maxOutputTokens").value(8192))
                .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath("$.generationConfig.temperature").doesNotExist())
                .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath("$.generationConfig.topP").doesNotExist())
                .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath("$.generationConfig.topK").doesNotExist())
                .andRespond(withSuccess(
                        geminiSays("SUMMARY: s\nREPLY 1: a\nREPLY 2: b\nREPLY 3: c\nReply: single"), MediaType.APPLICATION_JSON));

        mvc.perform(generate("generate")).andExpect(status().isOk());
        mvc.perform(generate("regenerate")).andExpect(status().isOk());
        mvc.perform(generate("generate-single")).andExpect(status().isOk());
    }

    /* ── Helpers ─────────────────────────────────────────────────────── */

    private void expectGenerationFailure(String address) throws Exception {
        mvc.perform(generate(address))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value(FAILURE_MESSAGE));
    }

    private MockHttpServletRequestBuilder generate(String address) throws Exception {
        return authed(post("/api/v1/email/" + address))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(Map.of("subject", "Hi", "emailContent", "Can we meet tomorrow?")));
    }

    private MockHttpServletRequestBuilder authed(MockHttpServletRequestBuilder request) {
        return request.header("Authorization", "Bearer " + token);
    }

    private long saveReply(String tone) throws Exception {
        String body = mvc.perform(authed(post("/api/v1/replies/save"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("emailSubject", "Hi",
                                "emailContent", "Can we meet tomorrow?",
                                "tone", tone,
                                "replyText", "Hello there"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("id").asLong();
    }

    private long saveReplyAt(LocalDateTime createdAt) throws Exception {
        long id = saveReply("professional");
        jdbc.update("UPDATE saved_replies SET created_at = ? WHERE id = ?", createdAt, id);
        return id;
    }

    private List<Long> historyIds(String query) throws Exception {
        String body = mvc.perform(authed(get("/api/v1/replies/history" + query)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        List<Long> ids = new ArrayList<>();
        for (JsonNode reply : mapper.readTree(body).get("content")) {
            ids.add(reply.get("id").asLong());
        }
        return ids;
    }

    private String geminiSays(String text) throws Exception {
        return geminiSays(text, "STOP");
    }

    private String geminiSays(String text, String finishReason) throws Exception {
        return json(Map.of("candidates", List.of(Map.of(
                "content", Map.of("parts", List.of(Map.of("text", text))),
                "finishReason", finishReason))));
    }

    private String json(Object value) throws Exception {
        return mapper.writeValueAsString(value);
    }
}
