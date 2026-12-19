package com.quillora.dto;

import java.util.Map;

public record ApiErrorResponse(
        int status,
        String message,
        Map<String, Object> details
) {
}
