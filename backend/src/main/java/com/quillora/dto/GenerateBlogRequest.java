package com.quillora.dto;

import jakarta.validation.constraints.Size;

public record GenerateBlogRequest(
        @Size(max = 200, message = "Title override must be at most 200 characters")
        String titleOverride,

        @Size(max = 1000, message = "Focus notes must be at most 1000 characters")
        String customFocusNotes
) {
}
