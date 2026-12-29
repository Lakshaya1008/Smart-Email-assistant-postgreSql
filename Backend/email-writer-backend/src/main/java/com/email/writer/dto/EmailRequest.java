package com.email.writer.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

/**
 * DTO representing an incoming request to generate an email reply.
 * Added `language` to support multi-language generation (e.g., "en", "hi", "es").
 */
@Data
public class EmailRequest {
    @Size(max = 500, message = "Email subject must not exceed 500 characters")
    private String subject;

    @NotBlank(message = "Email content is required")
    @Size(max = 2000, message = "Email content must not exceed 2000 characters")
    private String emailContent;

    @Size(max = 50, message = "Tone must not exceed 50 characters")
    private String tone;

    @Size(max = 10, message = "Language must not exceed 10 characters")
    private String language; // optional; default "en" at service layer if null

    @Size(max = 1000, message = "What the reply should say must not exceed 1000 characters")
    private String replyNotes; // optional; what the sender wants the reply to say
}
