package com.quillora.ai.provider;

public record AiResponse(
        String content,
        String model,
        AiUsage usage
) {
}
