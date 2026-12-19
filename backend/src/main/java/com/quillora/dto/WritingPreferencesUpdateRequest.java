package com.quillora.dto;

import com.quillora.model.WritingStyle;
import com.quillora.model.WritingTone;
import jakarta.validation.constraints.NotNull;

public record WritingPreferencesUpdateRequest(
        @NotNull(message = "Default tone is required")
        WritingTone defaultTone,

        @NotNull(message = "Writing style is required")
        WritingStyle writingStyle,

        String customInstructions
) {
}
