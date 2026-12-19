package com.quillora.dto;

import com.quillora.model.WritingStyle;
import com.quillora.model.WritingTone;

import java.time.Instant;
import java.util.List;

public record WritingPreferencesResponse(
        WritingTone defaultTone,
        WritingStyle writingStyle,
        String customInstructions,
        Instant updatedAt,
        List<PreferenceOptionResponse> toneOptions,
        List<PreferenceOptionResponse> styleOptions
) {
}
