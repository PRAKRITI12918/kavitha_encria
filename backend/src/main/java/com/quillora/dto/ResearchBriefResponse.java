package com.quillora.dto;

import com.quillora.model.ResearchBrief;

import java.time.Instant;
import java.util.List;

public record ResearchBriefResponse(
        String id,
        String projectId,
        String runId,
        String provider,
        String model,
        String recommendedTitle,
        String executiveSummary,
        List<ResearchBrief.CitedClaim> keyFindings,
        List<ResearchBrief.OutlineSection> outlineSections,
        List<String> gapsAndOpenQuestions,
        Instant createdAt,
        Instant updatedAt
) {
}
