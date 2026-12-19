package com.quillora.exception;

import java.util.Map;

public class ConflictException extends RuntimeException {

    private final Map<String, Object> details;

    public ConflictException(String message) {
        this(message, Map.of());
    }

    public ConflictException(String message, Map<String, Object> details) {
        super(message);
        this.details = details != null ? details : Map.of();
    }

    public Map<String, Object> getDetails() {
        return details;
    }
}
