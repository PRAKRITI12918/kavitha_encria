package com.quillora.dto;

import java.util.List;

public record WritingProfileUpdateRequest(
        List<String> sampleBlogIds,
        List<String> customSampleExcerpts,
        String derivedVoiceSummary
) {
}
