package com.quillora.dto;

import com.quillora.model.SourceFetchStatus;
import com.quillora.model.SourceType;

import java.time.Instant;

public record SourceResponse(
        String id,
        String projectId,
        String canonicalUrl,
        String domain,
        String title,
        String author,
        String publishedDate,
        SourceType sourceType,
        int trustScore,
        String excerpt,
        int wordCount,
        SourceFetchStatus fetchStatus,
        String fetchError,
        Instant fetchedAt
) {
}
