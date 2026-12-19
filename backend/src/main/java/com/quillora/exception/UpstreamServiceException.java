package com.quillora.exception;

import org.springframework.http.HttpStatus;

import java.util.Map;

public class UpstreamServiceException extends RuntimeException {

    private final HttpStatus status;
    private final Map<String, Object> details;

    public UpstreamServiceException(HttpStatus status, String message) {
        this(status, message, Map.of());
    }

    public UpstreamServiceException(HttpStatus status, String message, Map<String, Object> details) {
        super(message);
        this.status = status != null ? status : HttpStatus.BAD_GATEWAY;
        this.details = details != null ? details : Map.of();
    }

    public HttpStatus getStatus() {
        return status;
    }

    public Map<String, Object> getDetails() {
        return details;
    }
}
