package com.quillora.ai.provider;

public record AiUsage(
        int inputTokens,
        int outputTokens,
        double estimatedCostUsd
) {
    public static AiUsage empty() {
        return new AiUsage(0, 0, 0.0);
    }
}
