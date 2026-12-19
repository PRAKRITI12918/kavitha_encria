package com.quillora.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

public record ResearchProjectCreateRequest(
        @NotBlank(message = "Topic is required")
        @Size(max = 200, message = "Topic must be at most 200 characters")
        String topic,

        @Size(max = 4000, message = "Background notes must be at most 4000 characters")
        String userBackground,

        @Size(max = 8000, message = "Rough notes must be at most 8000 characters")
        String roughNotes,

        List<String> seedUrls,

        List<String> seedThoughtIds,

        List<String> preferredDomains
) {
}
