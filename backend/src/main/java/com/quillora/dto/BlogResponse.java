package com.quillora.dto;

import com.quillora.model.BlogStatus;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public record BlogResponse(
        String id,
        String title,
        Map<String, Object> contentJson,
        String plainText,
        String excerpt,
        int wordCount,
        BlogStatus status,
        List<String> sourceIds,
        List<String> thoughtIds,
        Long version,
        Instant createdAt,
        Instant updatedAt
) {
}
