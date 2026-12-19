package com.quillora.dto;

public record AiUsageSummaryResponse(
        String dateUtc,
        double spendUsd,
        double dailyCapUsd,
        double remainingUsd,
        int runCount,
        int totalInputTokens,
        int totalOutputTokens
) {
}
