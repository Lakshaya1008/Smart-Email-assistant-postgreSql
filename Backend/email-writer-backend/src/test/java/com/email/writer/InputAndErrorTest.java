package com.email.writer;

import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.springframework.test.web.client.match.MockRestRequestMatchers.anything;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=${TEST_DB_URL:jdbc:postgresql://localhost:5432/emailwriter_test}",
        "spring.datasource.username=${TEST_DB_USERNAME:emailwriter}",
        "spring.datasource.password=${TEST_DB_PASSWORD:emailwriter}",
        "gemini.api.url=http://gemini.test",
        "gemini.api.endpoint=/generate",
        "gemini.api.key=test-key",
        "jwt.secret=test-only-jwt-secret-that-is-long-enough-for-hs512-signing-0123456789",
        "app.limits.gemini-per-day=1000000"
})
@AutoConfigureMockMvc
class InputAndErrorTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private RestTemplate restTemplate;

    private String token;

    @BeforeEach
    void registerFreshUser() throws Exception {
        String name = "u" + UUID.randomUUID().toString().substring(0, 12);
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
    void emptyOrHugeEmailsNeverReachGemini() throws Exception {
        MockRestServiceServer gemini = MockRestServiceServer.createServer(restTemplate);
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withSuccess(
                mapper.writeValueAsString(Map.of("candidates", List.of(Map.of("content", Map.of("parts",
                        List.of(Map.of("text", "REPLY 1: a\nREPLY 2: b\nREPLY 3: c"))))))),
                MediaType.APPLICATION_JSON));

        for (String address : List.of("generate", "regenerate", "generate-single")) {
            generate(address, Map.of("emailContent", "   ")).andExpect(status().isBadRequest());
            generate(address, Map.of()).andExpect(status().isBadRequest());
            generate(address, Map.of("emailContent", "x".repeat(2001))).andExpect(status().isBadRequest());
        }
        generate("generate", Map.of("emailContent", "hello", "subject", "x".repeat(501)))
                .andExpect(status().isBadRequest());
        generate("generate", Map.of("emailContent", "hello", "tone", "x".repeat(51)))
                .andExpect(status().isBadRequest());
        generate("generate", Map.of("emailContent", "x".repeat(2000))).andExpect(status().isOk());
    }

    @Test
    void oversizedSavedRepliesAndPasswordsAreRefused() throws Exception {
        mvc.perform(authed(json(post("/api/v1/replies/save"), Map.of(
                        "emailSubject", "Hi", "emailContent", "text", "replyText", "x".repeat(10_001)))))
                .andExpect(status().isBadRequest());
        mvc.perform(json(post("/api/v1/auth/register"), Map.of(
                        "username", "longpw", "email", "longpw@example.com", "password", "x".repeat(73))))
                .andExpect(status().isBadRequest());
        // 40 letters, but 120 bytes
        mvc.perform(json(post("/api/v1/auth/register"), Map.of(
                        "username", "longpw", "email", "longpw@example.com", "password", "\u0939".repeat(40)))
                        .with(r -> {
                            r.setRemoteAddr(UUID.randomUUID().toString());
                            return r;
                        }))
                .andExpect(status().isBadRequest());
    }

    @Test
    void badRequestsAreNotReportedAsServerErrors() throws Exception {
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content("{oops"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/auth/login")).andExpect(status().isMethodNotAllowed());
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.TEXT_PLAIN).content("hi"))
                .andExpect(status().isUnsupportedMediaType());
        mvc.perform(authed(get("/api/v1/nothing-here"))).andExpect(status().isNotFound());
        mvc.perform(authed(put("/api/v1/replies/abc/favorite"))).andExpect(status().isBadRequest());
        mvc.perform(authed(get("/api/v1/replies/history?fromDate=yesterday"))).andExpect(status().isBadRequest());
        mvc.perform(authed(get("/api/v1/replies/history?page=-1&size=0"))).andExpect(status().isOk());
    }

    @Test
    void customHealthReportsTheDatabase() throws Exception {
        mvc.perform(get("/custom-health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.services.database").value("UP"));
    }

    private ResultActions generate(String address, Map<String, String> body) throws Exception {
        return mvc.perform(authed(json(post("/api/v1/email/" + address), body)));
    }

    private MockHttpServletRequestBuilder authed(MockHttpServletRequestBuilder request) {
        return request.header("Authorization", "Bearer " + token);
    }

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder request, Object body) throws Exception {
        return request.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
    }
}
