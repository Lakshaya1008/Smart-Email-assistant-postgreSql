package com.email.writer;

import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.client.RestTemplate;

import java.util.HashMap;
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

@SpringBootTest(properties = "app.limits.gemini-per-day=1000000")
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class InputAndErrorTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private RestTemplate restTemplate;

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
    void emptyOrHugeEmailsNeverReachGemini() throws Exception {
        MockRestServiceServer gemini = MockRestServiceServer.createServer(restTemplate);
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withSuccess(
                mapper.writeValueAsString(Map.of("candidates", List.of(Map.of("content", Map.of("parts",
                        List.of(Map.of("text", "REPLY 1: a\nREPLY 2: b\nREPLY 3: c"))), "finishReason", "STOP")))),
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
    void aRefusedPasswordIsNotWrittenToTheLog(CapturedOutput log) throws Exception {
        String tooShort = "Zq7#k";
        String tooLong = "Vx9!".repeat(19);
        for (String password : List.of(tooShort, tooLong)) {
            mvc.perform(json(post("/api/v1/auth/register"), Map.of(
                            "username", "quiet", "email", "quiet@example.com", "password", password))
                            .with(r -> {
                                r.setRemoteAddr(UUID.randomUUID().toString());
                                return r;
                            }))
                    .andExpect(status().isBadRequest());
        }

        assertThat(log.getAll())
                .contains("Validation failed", "Password must be 6 to 72 characters")
                .doesNotContain(tooShort, tooLong);
    }

    @Test
    void nothingTypedAtSignInOrInAnEmailReachesTheLog(CapturedOutput log) throws Exception {
        MockRestServiceServer gemini = MockRestServiceServer.createServer(restTemplate);
        gemini.expect(ExpectedCount.manyTimes(), anything()).andRespond(withSuccess(
                mapper.writeValueAsString(Map.of("candidates", List.of(Map.of("content", Map.of("parts",
                        List.of(Map.of("text", "REPLY 1: a\nREPLY 2: b\nREPLY 3: c"))), "finishReason", "STOP")))),
                MediaType.APPLICATION_JSON));
        // A password typed into the username box.
        mvc.perform(json(post("/api/v1/auth/login"), Map.of("username", "Typed_Secret_81", "password", "x"))
                        .with(r -> {
                            r.setRemoteAddr(UUID.randomUUID().toString());
                            return r;
                        }))
                .andExpect(status().isBadRequest());
        for (String address : List.of("generate", "regenerate")) {
            generate(address, Map.of("emailContent", "hello", "subject", "Biopsy results zq7"))
                    .andExpect(status().isOk());
        }
        // Not JSON: the password has no quotes.
        mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"sam\",\"password\":unquotedSecret42}"))
                .andExpect(status().isBadRequest());

        assertThat(log.getAll())
                .contains("Email generate for user", "Unreadable request")
                .doesNotContain("Typed_Secret_81", "Biopsy results zq7", "unquotedSecret42");
    }

    @Test
    void namesAndAddressesTooLongToStoreAreRefusedPolitely() throws Exception {
        String longName = "n".repeat(256);
        String longEmail = "a".repeat(60) + "@" + ("b".repeat(60) + ".").repeat(4) + "com";
        for (Map<String, String> tooLong : List.of(
                Map.of("firstName", longName), Map.of("lastName", longName), Map.of("email", longEmail))) {
            Map<String, String> body = new HashMap<>(Map.of(
                    "username", "longname", "email", "longname@example.com", "password", "secret123"));
            body.putAll(tooLong);
            mvc.perform(json(post("/api/v1/auth/register"), body)
                            .with(r -> {
                                r.setRemoteAddr(UUID.randomUUID().toString());
                                return r;
                            }))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("validation_error"));
        }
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
