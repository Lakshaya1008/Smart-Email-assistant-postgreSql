package com.email.writer;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A server with no mail key still starts, and says that reset is not available. */
@SpringBootTest(properties = "app.mail.brevo-key=")
@AutoConfigureMockMvc
class PasswordResetOffTest {

    @Autowired private MockMvc mvc;

    @Test
    void saysSoInsteadOfPromisingMail() throws Exception {
        mvc.perform(post("/api/v1/auth/password/forgot")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"someone@example.com\"}")
                        .with(r -> {
                            r.setRemoteAddr("10.250.1." + (System.nanoTime() % 250));
                            return r;
                        }))
                .andExpect(status().isServiceUnavailable());
    }
}
