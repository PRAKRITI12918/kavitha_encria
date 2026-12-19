package com.quillora.dto;

import com.quillora.model.ResearchProjectStatus;

import java.time.Instant;

public record ResearchProjectSummaryResponse(
        String id,
        String topic,
        ResearchProjectStatus status,
        int sourceCount,
        boolean hasBrief,
        int generatedBlogCount,
        String activeRunId,
        String lastError,
        Instant createdAt,
        Instant updatedAt
) {
}
