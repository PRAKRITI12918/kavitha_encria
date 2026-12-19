package com.quillora.search;

import com.quillora.ai.provider.ProviderCheckResult;
import com.quillora.ai.provider.ProviderId;
import com.quillora.config.SearchProperties;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.UpstreamServiceException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * Deprecated Google Custom Search JSON API provider.
 *
 * @deprecated Google Custom Search JSON API is closed to new customers and is
 *             scheduled for discontinuation on January 1, 2027. Use
 *             {@link TavilySearchProvider} instead.
 */
@Deprecated(since = "2026-12", forRemoval = true)
@Component
public class GoogleCustomSearchProvider implements SearchProvider {

    private static final Logger log = LoggerFactory.getLogger(GoogleCustomSearchProvider.class);

    private final SearchProperties searchProperties;
    private final JsonMapper jsonMapper;
    private final RestClient restClient;

    @Autowired
    public GoogleCustomSearchProvider(SearchProperties searchProperties, JsonMapper jsonMapper) {
        this(searchProperties, jsonMapper, buildRestClient(searchProperties.getGoogle()));
    }

    GoogleCustomSearchProvider(SearchProperties searchProperties, JsonMapper jsonMapper, RestClient restClient) {
        this.searchProperties = searchProperties;
        this.jsonMapper = jsonMapper;
        this.restClient = restClient;
    }

    private static RestClient buildRestClient(SearchProperties.GoogleSearchConfig config) {
        int timeoutSeconds = config != null ? config.getTimeoutSeconds() : 12;
        String baseUrl = (config != null && config.getBaseUrl() != null && !config.getBaseUrl().isBlank())
                ? config.getBaseUrl()
                : "https://www.googleapis.com/customsearch/v1";

        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.min(10, timeoutSeconds)))
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(timeoutSeconds));
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .build();
    }

    @Override
    public ProviderId id() {
        return ProviderId.GOOGLE_SEARCH;
    }

    @Override
    public boolean isConfigured() {
        return searchProperties.getGoogle().isConfigured();
    }

    @Override
    public ProviderCheckResult testConnection() {
        if (!isConfigured()) {
            return new ProviderCheckResult(
                    id().slug(),
                    false,
                    0L,
                    "Google Search API key and Engine ID are not configured."
            );
        }

        long startedNs = System.nanoTime();
        try {
            List<SearchResult> results = search("java collections documentation", 1);
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(
                    id().slug(),
                    true,
                    latencyMs,
                    "Connected to Google Programmable Search (" + results.size() + " sample result)."
            );
        } catch (UpstreamServiceException ex) {
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(id().slug(), false, latencyMs, ex.getMessage());
        } catch (Exception ex) {
            long latencyMs = (System.nanoTime() - startedNs) / 1_000_000L;
            return new ProviderCheckResult(id().slug(), false, latencyMs, "Google Search connection test failed.");
        }
    }

    @Override
    public List<SearchResult> search(String query, int maxResults) {
        if (!isConfigured()) {
            throw new BadRequestException("Google Search is not configured. Set GOOGLE_SEARCH_API_KEY and GOOGLE_SEARCH_ENGINE_ID.");
        }
        if (query == null || query.isBlank()) {
            return List.of();
        }
        int num = Math.max(1, Math.min(10, maxResults));
        SearchProperties.GoogleSearchConfig cfg = searchProperties.getGoogle();

        try {
            String raw = restClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .queryParam("key", cfg.getApiKey())
                            .queryParam("cx", cfg.getEngineId())
                            .queryParam("q", query.trim())
                            .queryParam("num", num)
                            .build())
                    .retrieve()
                    .body(String.class);

            return parseResults(raw);
        } catch (RestClientResponseException ex) {
            int status = ex.getStatusCode().value();
            log.warn("Google Search request failed with HTTP status {}", status);
            throw toUpstreamException(status);
        } catch (ResourceAccessException ex) {
            log.warn("Google Search request timed out");
            throw new UpstreamServiceException(HttpStatus.GATEWAY_TIMEOUT, "Google Search request timed out.");
        }
    }

    private List<SearchResult> parseResults(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        try {
            JsonNode root = jsonMapper.readTree(raw);
            JsonNode items = root.path("items");
            if (!items.isArray()) {
                return List.of();
            }
            List<SearchResult> results = new ArrayList<>();
            for (JsonNode item : items) {
                String link = item.path("link").asString("");
                if (!link.isBlank()) {
                    results.add(new SearchResult(
                            link,
                            item.path("title").asString(""),
                            item.path("snippet").asString(""),
                            item.path("displayLink").asString("")
                    ));
                }
            }
            return results;
        } catch (Exception ex) {
            throw new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "Unable to parse Google Search response.");
        }
    }

    private UpstreamServiceException toUpstreamException(int status) {
        return switch (status) {
            case 401, 403 -> new UpstreamServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Google Search authentication or quota failed (check GOOGLE_SEARCH_API_KEY and Engine ID)."
            );
            case 429 -> new UpstreamServiceException(HttpStatus.TOO_MANY_REQUESTS, "Google Search quota exceeded.");
            default -> new UpstreamServiceException(HttpStatus.BAD_GATEWAY, "Google Search returned HTTP " + status + ".");
        };
    }
}
