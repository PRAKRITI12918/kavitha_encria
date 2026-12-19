package com.quillora.dto;

import java.time.Instant;
import java.util.List;

public record WritingProfileResponse(
        List<String> sampleBlogIds,
        List<String> customSampleExcerpts,
        String derivedVoiceSummary,
        Instant updatedAt
) {
}
