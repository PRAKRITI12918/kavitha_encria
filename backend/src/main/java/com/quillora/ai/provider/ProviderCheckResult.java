package com.quillora.ai.provider;

public record ProviderCheckResult(
        String providerId,
        boolean ok,
        long latencyMs,
        String message
) {
}
