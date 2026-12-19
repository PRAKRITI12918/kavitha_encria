package com.quillora.dto;

import com.quillora.model.BlogStatus;

import java.time.Instant;

public record BlogSummaryResponse(
        String id,
        String title,
        String excerpt,
        BlogStatus status,
        int wordCount,
        Instant createdAt,
        Instant updatedAt
) {
}
