package com.quillora.dto;

import jakarta.validation.constraints.NotBlank;

public record ThoughtUpdateRequest(
        @NotBlank(message = "Content is required")
        String content,
        String category
) {
}
