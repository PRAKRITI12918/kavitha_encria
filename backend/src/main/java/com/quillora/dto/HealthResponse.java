package com.quillora.dto;

public record HealthResponse(
        String status,
        String database,
        String databaseName
) {
}
