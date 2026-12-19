package com.quillora.dto;

import com.quillora.model.BlogStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.Map;

public record BlogUpdateRequest(
        @NotNull(message = "expectedVersion is required")
        Long expectedVersion,

        @Size(max = 200, message = "Title must be at most 200 characters")
        String title,

        @NotNull(message = "contentJson is required")
        Map<String, Object> contentJson,

        BlogStatus status
) {
}
