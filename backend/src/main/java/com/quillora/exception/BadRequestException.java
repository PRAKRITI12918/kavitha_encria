package com.quillora.exception;

import java.util.Map;

public class BadRequestException extends RuntimeException {

    private final Map<String, Object> details;

    public BadRequestException(String message) {
        this(message, Map.of());
    }

    public BadRequestException(String message, Map<String, Object> details) {
        super(message);
        this.details = details != null ? details : Map.of();
    }

    public Map<String, Object> getDetails() {
        return details;
    }
}
