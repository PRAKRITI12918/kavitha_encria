package com.quillora.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AddSourceRequest(
        @NotBlank(message = "URL is required")
        @Size(max = 2000, message = "URL must be at most 2000 characters")
        String url
) {
}
