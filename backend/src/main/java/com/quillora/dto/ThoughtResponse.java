package com.quillora.dto;

import java.time.Instant;

public record ThoughtResponse(
        String id,
        String content,
        String category,
        Instant createdAt,
        Instant updatedAt
) {
}
