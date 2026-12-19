package com.quillora.ai.provider;

import java.util.Map;

public record AiRequest(
        String systemPrompt,
        String userPrompt,
        String model,
        String jsonSchemaName,
        Map<String, Object> jsonSchema,
        int maxOutputTokens,
        double temperature
) {
}
