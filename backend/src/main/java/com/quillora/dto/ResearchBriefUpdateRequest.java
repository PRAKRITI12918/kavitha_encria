package com.quillora.dto;

import com.quillora.model.ResearchBrief;
import jakarta.validation.constraints.Size;

import java.util.List;

public record ResearchBriefUpdateRequest(
        @Size(max = 200, message = "Recommended title must be at most 200 characters")
        String recommendedTitle,

        @Size(max = 6000, message = "Executive summary must be at most 6000 characters")
        String executiveSummary,

        List<ResearchBrief.CitedClaim> keyFindings,

        List<ResearchBrief.OutlineSection> outlineSections,

        List<String> gapsAndOpenQuestions
) {
}
