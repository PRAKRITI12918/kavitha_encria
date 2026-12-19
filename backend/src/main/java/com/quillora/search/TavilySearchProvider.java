package com.quillora.search;

import com.quillora.ai.provider.ProviderCheckResult;
import com.quillora.ai.provider.ProviderId;
import com.quillora.config.ResearchSafetyProperties;
import com.quillora.config.SearchProperties;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.UpstreamServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Primary;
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

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Primary {@link SearchProvider} backed by the Tavily Search REST API.
 * Discovers candidate URLs only; actual page retrieval is routed through {@code SafeWebFetcher}.
 */
@Component
@Primary
public class TavilySearchProvider implements SearchProvider {

    private static final Logger log = LoggerFactory.getLogger(TavilySearchProvider.class);
    private static final String DEFAULT_BASE_URL = "https://api.tavily.com";
    private static final int MAX_RETRIES = 2;
    private static final long BASE_BACKOFF_MS = 400L;
    private static final long MAX_RETRY_AFTER_MS = 10_000L;
    private static final int TAVILY_API_MAX_RESULTS = 20;
    private static final Set<String> ALLOWED_SEARCH_DEPTHS = Set.of("basic", "advanced", "fast", "ultra-fast");

    private final SearchProperties searchProperties;
    private final ResearchSafetyProperties safetyProperties;
    private final JsonMapper jsonMapper;
    private final RestClient restClient;
    private final Sleeper sleeper;

    @FunctionalInterface
    interface Sleeper {
        void sleep(long millis) throws InterruptedException;
    }

    @Autowired
    public TavilySearchProvider(
            SearchProperties searchProperties,
            ResearchSafetyProperties safetyProperties,
            JsonMapper jsonMapper
    ) {
        this(
                searchProperties,
                safetyProperties,
                jsonMapper,
                buildRestClient(searchProperties.getTavily()),
                Thread::sleep
        );
    }

    TavilySearchProvider(
            SearchProperties searchProperties,
            ResearchSafetyProperties safetyProperties,
            JsonMapper jsonMapper,
            RestClient restClient,
            Sleeper sleeper
    ) {
        this.searchProperties = searchProperties;
        this.safetyProperties = safetyProperties;
        this.jsonMapper = jsonMapper;
        this.restClient = restClient;
        this.sleeper = sleeper;
    }

    private static RestClient buildRestClient(SearchProperties.TavilySearchConfig config) {
        int timeoutSeconds = config != null ? config.getTimeoutSeconds() : 15;
        String baseUrl = (config != null && config.getBaseUrl() != null && !config.getBaseUrl().isBlank())
                ? config.getBaseUrl()
                : DEFAULT_BASE_URL;

        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.min(10, timeoutSeconds)))
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(timeoutSeconds));
        return RestClient.builder()
                .baseUrl(trimTrailingSlash(baseUrl))
                .requestFactory(factory)
                .build();
    }

    @Override
    public ProviderId id() {
        return ProviderId.TAVILY_SEARCH;
    }

    @Override
    public boolean isConfigured() {
        return searchProperties.getTavily().isConfigured();
    }

    @Override
    public ProviderCheckResult testConnection() {
        if (!isConfigured()) {
            return new ProviderCheckResult(
                    id().slug(),
                    false,
                    0L,
                    "Tavily API key is not configured."
            );
        }

        long startedNs = System.nanoTime();
        try {
            List<SearchResult> results = executeSearch("java collections documentation", 1, "basic", 0);
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(
                    id().slug(),
                    true,
                    latencyMs,
                    "Connected to Tavily Search (" + results.size() + " sample result)."
            );
        } catch (UpstreamServiceException ex) {
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(id().slug(), false, latencyMs, ex.getMessage());
        } catch (Exception ex) {
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(id().slug(), false, latencyMs, "Tavily Search connection test failed.");
        }
    }

    @Override
    public List<SearchResult> search(String query, int maxResults) {
        if (!isConfigured()) {
            throw new BadRequestException("Tavily Search is not configured. Set TAVILY_API_KEY in the backend environment.");
        }
        if (query == null || query.isBlank()) {
            return List.of();
        }

        SearchProperties.TavilySearchConfig cfg = searchProperties.getTavily();
        int configuredLimit = Math.max(1, cfg.getMaxResultsPerQuery());
        int safetyLimit = Math.max(1, safetyProperties.getMaxSourcesPerRun());
        int requested = maxResults > 0 ? maxResults : configuredLimit;
        int effectiveMax = Math.max(1, Math.min(TAVILY_API_MAX_RESULTS, Math.min(requested, Math.min(configuredLimit, safetyLimit))));

        String depth = resolveSearchDepth(cfg.getSearchDepth());
        return executeSearch(query.trim(), effectiveMax, depth, MAX_RETRIES);
    }

    private List<SearchResult> executeSearch(String query, int maxResults, String searchDepth, int maxRetries) {
        SearchProperties.TavilySearchConfig cfg = searchProperties.getTavily();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("query", query);
        payload.put("search_depth", searchDepth);
        payload.put("max_results", maxResults);
        payload.put("include_answer", false);
        payload.put("include_raw_content", false);
        payload.put("include_images", false);

        for (int attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                String raw = restClient.post()
                        .uri("/search")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + cfg.getApiKey())
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(payload)
                        .retrieve()
                        .body(String.class);
                return parseResults(raw, maxResults);
            } catch (RestClientResponseException ex) {
                int status = ex.getStatusCode().value();
                if (attempt < maxRetries && isRetryableStatus(status)) {
                    pauseBeforeRetry(attempt, parseRetryAfterMs(ex.getResponseHeaders()));
                    continue;
                }
                log.warn("Tavily Search request failed with HTTP status {}", status);
                throw toUpstreamException(status);
            } catch (ResourceAccessException ex) {
                if (attempt < maxRetries) {
                    pauseBeforeRetry(attempt, -1L);
                    continue;
                }
                log.warn("Tavily Search request timed out");
                throw new UpstreamServiceException(HttpStatus.GATEWAY_TIMEOUT, "Tavily Search request timed out.");
            }
        }

        throw new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "Tavily Search request failed after retries.");
    }

    private List<SearchResult> parseResults(String raw, int maxResults) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        try {
            JsonNode root = jsonMapper.readTree(raw);
            JsonNode items = root.path("results");
            if (!items.isArray()) {
                return List.of();
            }
            List<SearchResult> results = new ArrayList<>();
            for (JsonNode item : items) {
                if (results.size() >= maxResults) {
                    break;
                }
                String url = item.path("url").asString("").trim();
                if (url.isBlank() || !isHttpOrHttps(url)) {
                    continue;
                }
                String title = item.path("title").asString("").trim();
                String snippet = item.path("content").asString("").trim();
                String displayLink = extractDomain(url);
                results.add(new SearchResult(url, title, snippet, displayLink));
            }
            return results;
        } catch (Exception ex) {
            throw new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "Unable to parse Tavily Search response.");
        }
    }

    private String resolveSearchDepth(String configuredDepth) {
        if (configuredDepth == null || configuredDepth.isBlank()) {
            return "basic";
        }
        String normalized = configuredDepth.trim().toLowerCase(Locale.ROOT);
        return ALLOWED_SEARCH_DEPTHS.contains(normalized) ? normalized : "basic";
    }

    private boolean isHttpOrHttps(String url) {
        String lower = url.toLowerCase(Locale.ROOT);
        return lower.startsWith("http://") || lower.startsWith("https://");
    }

    private String extractDomain(String url) {
        try {
            URI uri = URI.create(url);
            String host = uri.getHost();
            return host != null ? host.toLowerCase(Locale.ROOT) : "";
        } catch (IllegalArgumentException ex) {
            return "";
        }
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
            throw new UpstreamServiceException(HttpStatus.GATEWAY_TIMEOUT, "Tavily Search request was interrupted.");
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
            case 401, 403 -> "Tavily authentication failed. Check TAVILY_API_KEY.";
            case 429 -> "Tavily rate limit or usage quota exceeded.";
            case 502, 503, 504 -> "Tavily service is temporarily unavailable (HTTP " + status + ").";
            default -> "Tavily Search returned HTTP " + status + ".";
        };
    }

    private static String trimTrailingSlash(String value) {
        return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
    }
}
