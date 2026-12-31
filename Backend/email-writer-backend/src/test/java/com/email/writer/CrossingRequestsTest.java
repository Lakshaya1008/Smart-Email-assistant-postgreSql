package com.email.writer;

import com.email.writer.entity.User;
import com.email.writer.service.UserService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Two requests that cross: the second one lands between the first one's look and its write. */
@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
class CrossingRequestsTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private PasswordEncoder passwordEncoder;
    @MockitoSpyBean private UserService userService;

    @Test
    void signingOutDoesNotBringBackAPasswordChangedMeanwhile() throws Exception {
        String name = freshName();
        String token = mapper.readTree(signUp(name, name + "@example.com")
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("token").asString();
        // The password is changed right after sign-out has read the account.
        doAnswer(call -> {
            User read = (User) call.callRealMethod();
            jdbc.update("UPDATE users SET password = ? WHERE username = ?",
                    passwordEncoder.encode("changed-meanwhile"), name);
            return read;
        }).when(userService).findByUsername(name);

        mvc.perform(post("/api/v1/auth/logout").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());

        login(name, "changed-meanwhile").andExpect(status().isOk());
        login(name, "secret123").andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/replies/history").header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void theSecondOfTwoSignUpsAtOnceIsRefusedWithoutLoggingTheAddress(CapturedOutput log) throws Exception {
        String first = freshName();
        String email = first + "-twice@example.com";
        signUp(first, email).andExpect(status().isOk());
        // The second request looked before the first one had saved.
        doReturn(false).doCallRealMethod().when(userService).existsByEmail(email);

        String body = signUp(freshName(), email).andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString();

        assertThat(body).contains("couldn't create an account");
        assertThat(log.getAll()).doesNotContain(email);
    }

    private static String freshName() {
        return "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
    }

    private ResultActions signUp(String name, String email) throws Exception {
        return send("/api/v1/auth/register", Map.of("username", name, "email", email, "password", "secret123"));
    }

    private ResultActions login(String name, String password) throws Exception {
        return send("/api/v1/auth/login", Map.of("username", name, "password", password));
    }

    private ResultActions send(String path, Object body) throws Exception {
        String from = UUID.randomUUID().toString();
        return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsString(body))
                .with(r -> {
                    r.setRemoteAddr(from);
                    return r;
                }));
    }
}
