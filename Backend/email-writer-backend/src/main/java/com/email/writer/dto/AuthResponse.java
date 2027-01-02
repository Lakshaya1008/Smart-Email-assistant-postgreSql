package com.email.writer.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

/**
 * Authentication response sent at login/register (a short-lived JWT).
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AuthResponse {
    private String token;
    private String type = "Bearer";
    private Long id;
    private String username;
    private String email;
    private String firstName;
    private String lastName;
    /** When this browser has to sign in again if it is not used, in epoch milliseconds. */
    private Long refreshExpiresAt;
    /** Goes to the browser as a cookie that scripts cannot read, never in the body. */
    @JsonIgnore
    @ToString.Exclude
    private String refreshToken;

    public AuthResponse(String token, Long id, String username, String email, String firstName, String lastName) {
        this.token = token;
        this.id = id;
        this.username = username;
        this.email = email;
        this.firstName = firstName;
        this.lastName = lastName;
    }
}
