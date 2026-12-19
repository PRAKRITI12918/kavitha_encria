package com.quillora.dto;

public record ProviderStatusResponse(
        String id,
        String displayName,
        String kind,
        boolean configured,
        boolean available,
        String defaultModel,
        String statusMessage
) {
}
