package com.quillora.dto;

import com.quillora.model.ResearchProjectStatus;

import java.time.Instant;
import java.util.List;

public record ResearchProjectDetailResponse(
        String id,
        String topic,
        String userBackground,
        String roughNotes,
        List<String> seedUrls,
        List<String> seedThoughtIds,
        List<String> preferredDomains,
        List<String> generatedBlogIds,
        ResearchProjectStatus status,
        String activeRunId,
        String lastError,
        List<SourceResponse> sources,
        ResearchBriefResponse latestBrief,
        List<GenerationRunResponse> runs,
        Instant createdAt,
        Instant updatedAt
) {
}
