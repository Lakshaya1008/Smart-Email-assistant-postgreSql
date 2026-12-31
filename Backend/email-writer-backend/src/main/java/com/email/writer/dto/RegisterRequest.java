package com.email.writer.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.nio.charset.StandardCharsets;

/**
 * DTO for registration.
 * <p>
 * Field requirements:
 * <ul>
 *   <li><b>username</b>: Required, 3-50 letters, numbers or underscores, must be unique.</li>
 *   <li><b>email</b>: Required, must be a valid email, must be unique.</li>
 *   <li><b>password</b>: Required, minimum 6 characters.</li>
 *   <li><b>firstName</b>: Optional.</li>
 *   <li><b>lastName</b>: Optional.</li>
 * </ul>
 */
@Data
public class RegisterRequest {
    /** The reset mail prints the username, so it must not be able to carry a sentence or a link. */
    public static final String USERNAME_PATTERN = "[a-zA-Z0-9_]+";

    /**
     * Username (required, 3-50 characters, unique)
     */
    @NotBlank(message = "Username is required")
    @Size(min = 3, max = 50, message = "Username must be between 3 and 50 characters")
    @Pattern(regexp = USERNAME_PATTERN, message = "Username can only have letters, numbers and underscores")
    private String username;

    /**
     * Email (required, valid format, unique)
     */
    @Email(message = "Email must be valid")
    @NotBlank(message = "Email is required")
    @Size(max = 255, message = "Email must not exceed 255 characters")
    private String email;

    /**
     * Password (required, min 6 characters)
     */
    @NotBlank(message = "Password is required")
    @Size(min = 6, max = 72, message = "Password must be 6 to 72 characters")
    private String password;

    /** The password hash takes at most 72 bytes; other alphabets use several bytes a letter. */
    @AssertTrue(message = "Password is too long")
    public boolean isPasswordShortEnough() {
        return password == null || password.getBytes(StandardCharsets.UTF_8).length <= 72;
    }

    /**
     * First name (optional)
     */
    @Size(max = 255, message = "First name must not exceed 255 characters")
    private String firstName;

    /**
     * Last name (optional)
     */
    @Size(max = 255, message = "Last name must not exceed 255 characters")
    private String lastName;
}
