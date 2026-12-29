package com.email.writer.exception;

/** Gemini failed or gave no complete answer. The message is shown to the user. */
public class ReplyGenerationException extends RuntimeException {

    public ReplyGenerationException(Throwable cause) {
        super("Couldn't write replies, try again", cause);
    }

    public ReplyGenerationException(String message, Throwable cause) {
        super(message, cause);
    }

    public ReplyGenerationException() {
        this(null);
    }
}
