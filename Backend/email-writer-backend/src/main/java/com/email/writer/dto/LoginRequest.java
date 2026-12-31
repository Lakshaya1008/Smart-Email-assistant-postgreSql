package com.email.writer.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

/**
 * DTO for login.
 */
@Data
public class LoginRequest {
    /** A username or an email address. */
    @NotBlank
    private String username;

    @NotBlank
    private String password;
}
