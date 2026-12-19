package com.quillora.ai.provider;

import com.quillora.config.AiProperties;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.UpstreamServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

@Component
public class OpenAiProvider implements AiProvider {

    private static final Logger log = LoggerFactory.getLogger(OpenAiProvider.class);
    private static final int MAX_RETRIES = 2;
    private static final long BASE_BACKOFF_MS = 400L;
    private static final long MAX_RETRY_AFTER_MS = 10_000L;

    private final AiProperties aiProperties;
    private final JsonMapper jsonMapper;
    private final RestClient restClient;
    private final Sleeper sleeper;

    @FunctionalInterface
    interface Sleeper {
        void sleep(long millis) throws InterruptedException;
    }

    @Autowired
    public OpenAiProvider(AiProperties aiProperties, JsonMapper jsonMapper) {
        this(aiProperties, jsonMapper, buildRestClient(aiProperties.getOpenai()), Thread::sleep);
    }

    OpenAiProvider(AiProperties aiProperties, JsonMapper jsonMapper, RestClient restClient, Sleeper sleeper) {
        this.aiProperties = aiProperties;
        this.jsonMapper = jsonMapper;
        this.restClient = restClient;
        this.sleeper = sleeper;
    }

    private static RestClient buildRestClient(AiProperties.ProviderConfig config) {
        int timeoutSeconds = config != null ? config.getTimeoutSeconds() : 45;
        String baseUrl = (config != null && config.getBaseUrl() != null && !config.getBaseUrl().isBlank())
                ? config.getBaseUrl()
                : "https://api.openai.com/v1";

        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.min(10, timeoutSeconds)))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(timeoutSeconds));

        return RestClient.builder()
                .baseUrl(trimTrailingSlash(baseUrl))
                .requestFactory(requestFactory)
                .build();
    }

    @Override
    public ProviderId id() {
        return ProviderId.OPENAI;
    }

    @Override
    public boolean isConfigured() {
        return aiProperties.getOpenai().hasApiKey();
    }

    @Override
    public String defaultModel() {
        String model = aiProperties.getOpenai().getModel();
        return (model != null && !model.isBlank()) ? model : "gpt-4.1-mini";
    }

    @Override
    public ProviderCheckResult testConnection() {
        if (!isConfigured()) {
            return new ProviderCheckResult(id().slug(), false, 0L, "OpenAI API key is not configured.");
        }

        long startedNs = System.nanoTime();
        try {
            String body = restClient.get()
                    .uri("/models/{model}", defaultModel())
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + aiProperties.getOpenai().getApiKey())
                    .retrieve()
                    .body(String.class);

            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            if (body != null && !body.isBlank()) {
                return new ProviderCheckResult(
                        id().slug(),
                        true,
                        latencyMs,
                        "Connected to OpenAI (" + defaultModel() + ")."
                );
            }
            return new ProviderCheckResult(id().slug(), false, latencyMs, "OpenAI returned an empty response.");
        } catch (RestClientResponseException ex) {
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(id().slug(), false, latencyMs, mapHttpFailureMessage(ex.getStatusCode().value()));
        } catch (ResourceAccessException ex) {
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(id().slug(), false, latencyMs, "Timed out reaching OpenAI API.");
        } catch (Exception ex) {
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(id().slug(), false, latencyMs, "OpenAI connection test failed.");
        }
    }

    @Override
    public AiResponse complete(AiRequest request) {
        if (!isConfigured()) {
            throw new BadRequestException("OpenAI API key is not configured. Set OPENAI_API_KEY in the backend environment.");
        }

        String model = (request.model() != null && !request.model().isBlank()) ? request.model() : defaultModel();
        Map<String, Object> payload = buildPayload(request, model);

        for (int attempt = 0; attempt <= MAX_RETRIES; attempt++) {
            try {
                String rawBody = restClient.post()
                        .uri("/chat/completions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + aiProperties.getOpenai().getApiKey())
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(payload)
                        .retrieve()
                        .body(String.class);

                return parseCompletionResponse(rawBody, model);
            } catch (RestClientResponseException ex) {
                int status = ex.getStatusCode().value();
                if (attempt < MAX_RETRIES && isRetryableStatus(status)) {
                    pauseBeforeRetry(attempt, parseRetryAfterMs(ex.getResponseHeaders()));
                    continue;
                }
                log.warn("OpenAI completion failed with HTTP status {} for model {}", status, model);
                throw toUpstreamException(status);
            } catch (ResourceAccessException ex) {
                if (attempt < MAX_RETRIES) {
                    pauseBeforeRetry(attempt, -1L);
                    continue;
                }
                log.warn("OpenAI completion timed out for model {}", model);
                throw new UpstreamServiceException(HttpStatus.GATEWAY_TIMEOUT, "OpenAI request timed out.");
            }
        }

        throw new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "OpenAI request failed after retries.");
    }

    private Map<String, Object> buildPayload(AiRequest request, String model) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", model);
        payload.put("messages", List.of(
                Map.of("role", "system", "content", request.systemPrompt() != null ? request.systemPrompt() : ""),
                Map.of("role", "user", "content", request.userPrompt() != null ? request.userPrompt() : "")
        ));
        if (request.maxOutputTokens() > 0) {
            payload.put("max_tokens", request.maxOutputTokens());
        }
        payload.put("temperature", request.temperature());

        if (request.jsonSchema() != null && !request.jsonSchema().isEmpty()) {
            String schemaName = (request.jsonSchemaName() != null && !request.jsonSchemaName().isBlank())
                    ? request.jsonSchemaName()
                    : "structured_output";
            payload.put("response_format", Map.of(
                    "type", "json_schema",
                    "json_schema", Map.of(
                            "name", schemaName,
                            "strict", true,
                            "schema", request.jsonSchema()
                    )
            ));
        } else if (request.jsonSchemaName() != null && "json_object".equalsIgnoreCase(request.jsonSchemaName())) {
            payload.put("response_format", Map.of("type", "json_object"));
        }
        return payload;
    }

    private AiResponse parseCompletionResponse(String rawBody, String fallbackModel) {
        if (rawBody == null || rawBody.isBlank()) {
            throw new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "OpenAI returned an empty completion response.");
        }
        try {
            JsonNode root = jsonMapper.readTree(rawBody);
            String resolvedModel = root.path("model").asString(fallbackModel);
            JsonNode firstChoice = root.path("choices").path(0);
            String content = firstChoice.path("message").path("content").asString("");
            if (content.isBlank()) {
                throw new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "OpenAI returned empty content.");
            }
            int inputTokens = Math.max(0, root.path("usage").path("prompt_tokens").asInt(0));
            int outputTokens = Math.max(0, root.path("usage").path("completion_tokens").asInt(0));
            double estimatedCost = estimateCostUsd(inputTokens, outputTokens);
            return new AiResponse(content, resolvedModel, new AiUsage(inputTokens, outputTokens, estimatedCost));
        } catch (UpstreamServiceException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "Unable to parse OpenAI response JSON.");
        }
    }

    private double estimateCostUsd(int inputTokens, int outputTokens) {
        AiProperties.ProviderConfig cfg = aiProperties.getOpenai();
        double inCost = (inputTokens / 1_000_000.0) * cfg.getInputCostPer1mTokens();
        double outCost = (outputTokens / 1_000_000.0) * cfg.getOutputCostPer1mTokens();
        return Math.round((inCost + outCost) * 1_000_000.0) / 1_000_000.0;
    }

    private void pauseBeforeRetry(int attempt, long retryAfterMs) {
        long jitter = ThreadLocalRandom.current().nextLong(50L, 200L);
        long delayMs = retryAfterMs > 0
                ? Math.min(MAX_RETRY_AFTER_MS, retryAfterMs)
                : (BASE_BACKOFF_MS * (1L << attempt)) + jitter;
        try {
            sleeper.sleep(delayMs);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new UpstreamServiceException(HttpStatus.GATEWAY_TIMEOUT, "OpenAI request was interrupted.");
        }
    }

    private boolean isRetryableStatus(int status) {
        return status == 429 || status == 502 || status == 503 || status == 504;
    }

    private long parseRetryAfterMs(HttpHeaders headers) {
        if (headers == null) {
            return -1L;
        }
        String value = headers.getFirst(HttpHeaders.RETRY_AFTER);
        if (value == null || value.isBlank()) {
            return -1L;
        }
        try {
            long seconds = Long.parseLong(value.trim());
            return seconds > 0 ? seconds * 1000L : -1L;
        } catch (NumberFormatException ex) {
            return -1L;
        }
    }

    private UpstreamServiceException toUpstreamException(int status) {
        if (status == 429) {
            return new UpstreamServiceException(HttpStatus.TOO_MANY_REQUESTS, mapHttpFailureMessage(status));
        }
        if (status == 504) {
            return new UpstreamServiceException(HttpStatus.GATEWAY_TIMEOUT, mapHttpFailureMessage(status));
        }
        return new UpstreamServiceException(HttpStatus.BAD_GATEWAY, mapHttpFailureMessage(status));
    }

    private String mapHttpFailureMessage(int status) {
        return switch (status) {
            case 401, 403 -> "OpenAI authentication failed. Check OPENAI_API_KEY.";
            case 404 -> "Configured OpenAI model was not found (" + defaultModel() + ").";
            case 429 -> "OpenAI rate limit or quota exceeded.";
            case 502, 503, 504 -> "OpenAI service is temporarily unavailable (HTTP " + status + ").";
            default -> "OpenAI API returned HTTP " + status + ".";
        };
    }

    private static String trimTrailingSlash(String value) {
        return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
    }
}
