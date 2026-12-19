package com.quillora.ai.provider;

public interface AiProvider {

    ProviderId id();

    boolean isConfigured();

    String defaultModel();

    ProviderCheckResult testConnection();

    AiResponse complete(AiRequest request);
}
