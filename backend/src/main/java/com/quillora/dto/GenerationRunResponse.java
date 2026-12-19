package com.quillora.dto;

import com.quillora.model.GenerationStage;
import com.quillora.model.GenerationStatus;

import java.time.Instant;

public record GenerationRunResponse(
        String id,
        String projectId,
        GenerationStage stage,
        GenerationStatus status,
        String progressStep,
        int progressPercent,
        String provider,
        String model,
        int inputTokens,
        int outputTokens,
        double estimatedCostUsd,
        String errorMessage,
        String resultBriefId,
        String resultBlogId,
        Instant startedAt,
        Instant finishedAt,
        Instant createdAt
) {
}
