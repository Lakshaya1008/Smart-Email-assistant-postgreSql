package com.email.writer;

import com.email.writer.config.AppConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.client.RestTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.anything;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The build runs tests with the machine clock set to India time (see pom.xml).
@SpringBootTest(properties = "app.limits.gemini-per-day=1000000")
@AutoConfigureMockMvc
class TimesSearchAndRepliesTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private RestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;

    private String token;

    @BeforeEach
    void registerFreshUser() throws Exception {
        String name = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
        String body = mvc.perform(json(post("/api/v1/auth/register"),
                        Map.of("username", name, "email", name + "@example.com", "password", "secret123"))
                        .with(r -> {
                            r.setRemoteAddr(name);
                            return r;
                        }))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        token = mapper.readTree(body).get("token").asString();
    }

    @Test
    void timesAreStoredInUtcWhateverTheMachineClockSays() throws Exception {
        save("Meeting", "Hello");

        String created = content("/api/v1/replies/history").get(0).get("createdAt").asString();

        assertThat(LocalDateTime.parse(created))
                .isCloseTo(LocalDateTime.now(ZoneOffset.UTC), org.assertj.core.api.Assertions.within(1, ChronoUnit.MINUTES));
    }

    @Test
    void dateFilterCountsDaysWhereTheViewerIs() throws Exception {
        // 20:00 UTC on 9 March is already 01:30 on 10 March in India.
        long id = saveAt(LocalDateTime.of(2025, 3, 9, 20, 0), "Meeting", "Hello");

        String day = "/api/v1/replies/history?fromDate=2025-03-10&toDate=2025-03-10";
        assertThat(ids(content(day + "&zone=Asia/Kolkata"))).containsExactly(id);
        assertThat(ids(content(day))).isEmpty();
        mvc.perform(authed(get(day + "&zone=Nowhere/Town"))).andExpect(status().isBadRequest());
    }

    @Test
    void searchFollowsTheDateAndFavouriteFilters() throws Exception {
        long old = saveAt(LocalDateTime.of(2025, 1, 5, 12, 0), "Invoice", "Paid");
        long recent = saveAt(LocalDateTime.of(2025, 3, 5, 12, 0), "Invoice", "Sent");
        long favourite = saveAt(LocalDateTime.of(2025, 3, 6, 12, 0), "Invoice", "Kept");
        mvc.perform(authed(put("/api/v1/replies/" + favourite + "/favorite"))).andExpect(status().isOk());

        assertThat(found("q=invoice")).containsExactly(favourite, recent, old);
        assertThat(found("q=invoice&fromDate=2025-03-01")).containsExactly(favourite, recent);
        assertThat(found("q=invoice&toDate=2025-02-01")).containsExactly(old);
        assertThat(found("q=invoice&favorite=true")).containsExactly(favourite);
        assertThat(found("q=invoice&tone=casual")).isEmpty();
    }

    @Test
    void exportShowsTimesWhereTheViewerIs() throws Exception {
        saveAt(LocalDateTime.of(2025, 3, 9, 20, 0), "Meeting", "Hello");

        String csv = mvc.perform(authed(get("/api/v1/replies/export?zone=Asia/Kolkata")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        assertThat(csv).contains("2025-03-10 01:30:00");
    }

    @Test
    void geminiGetsSixtySecondsToAnswer() {
        // A fresh one: other tests swap the request factory of the shared bean.
        ClientHttpRequestFactory factory = new AppConfig().restTemplate().getRequestFactory();

        assertThat(ReflectionTestUtils.getField(factory, "readTimeout")).isEqualTo(60_000);
    }

    @Test
    void boldLabelsAreUnderstood() throws Exception {
        geminiAnswers("**SUMMARY:** s\n\n**Reply 1:** one\n\n**REPLY 2**: two\n\n**REPLY 3:**\nthree");

        mvc.perform(generate("generate"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary").value("s"))
                .andExpect(jsonPath("$.replies[0]").value("one"))
                .andExpect(jsonPath("$.replies[1]").value("two"))
                .andExpect(jsonPath("$.replies[2]").value("three"));
    }

    @Test
    void singleReplyKeepsTextAfterTheWordReply() throws Exception {
        geminiAnswers("**Summary:** s\n**Reply:** Thanks. To confirm your reply: we meet at ten.");

        mvc.perform(generate("generate-single"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary").value("s"))
                .andExpect(jsonPath("$.reply").value("Thanks. To confirm your reply: we meet at ten."));
    }

    private void geminiAnswers(String text) throws Exception {
        MockRestServiceServer.createServer(restTemplate)
                .expect(ExpectedCount.manyTimes(), anything())
                .andRespond(withSuccess(mapper.writeValueAsString(Map.of("candidates", List.of(Map.of(
                        "content", Map.of("parts", List.of(Map.of("text", text))),
                        "finishReason", "STOP")))), MediaType.APPLICATION_JSON));
    }

    private MockHttpServletRequestBuilder generate(String address) throws Exception {
        return authed(json(post("/api/v1/email/" + address), Map.of("emailContent", "Can we meet?")));
    }

    private long save(String subject, String reply) throws Exception {
        String body = mvc.perform(authed(json(post("/api/v1/replies/save"), Map.of(
                        "emailSubject", subject, "emailContent", "text", "tone", "professional", "replyText", reply))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("id").asLong();
    }

    private long saveAt(LocalDateTime utc, String subject, String reply) throws Exception {
        long id = save(subject, reply);
        jdbc.update("UPDATE saved_replies SET created_at = ? WHERE id = ?", utc, id);
        return id;
    }

    private JsonNode content(String url) throws Exception {
        return read(url).get("content");
    }

    private List<Long> found(String query) throws Exception {
        return ids(read("/api/v1/replies/search?" + query).get("results"));
    }

    private JsonNode read(String url) throws Exception {
        return mapper.readTree(mvc.perform(authed(get(url)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private List<Long> ids(JsonNode replies) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode reply : replies) ids.add(reply.get("id").asLong());
        return ids;
    }

    private MockHttpServletRequestBuilder authed(MockHttpServletRequestBuilder request) {
        return request.header("Authorization", "Bearer " + token);
    }

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
    }
}
