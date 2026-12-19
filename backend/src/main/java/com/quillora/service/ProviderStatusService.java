package com.quillora.service;

import com.quillora.ai.provider.AiProvider;
import com.quillora.ai.provider.ProviderCheckResult;
import com.quillora.ai.provider.ProviderId;
import com.quillora.config.AiProperties;
import com.quillora.config.SearchProperties;
import com.quillora.dto.ProviderStatusResponse;
import com.quillora.exception.BadRequestException;
import com.quillora.search.SearchProvider;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

@Service
public class ProviderStatusService {

    private final Map<ProviderId, AiProvider> aiProviders = new EnumMap<>(ProviderId.class);
    private final Map<ProviderId, SearchProvider> searchProviders = new EnumMap<>(ProviderId.class);
    private final AiProperties aiProperties;
    private final SearchProperties searchProperties;

    public ProviderStatusService(
            List<AiProvider> registeredAiProviders,
            List<SearchProvider> registeredSearchProviders,
            AiProperties aiProperties,
            SearchProperties searchProperties
    ) {
        for (AiProvider provider : registeredAiProviders) {
            aiProviders.put(provider.id(), provider);
        }
        for (SearchProvider provider : registeredSearchProviders) {
            searchProviders.put(provider.id(), provider);
        }
        this.aiProperties = aiProperties;
        this.searchProperties = searchProperties;
    }

    public List<ProviderStatusResponse> listStatuses() {
        List<ProviderStatusResponse> statuses = new ArrayList<>();
        statuses.add(buildAiStatus(ProviderId.OPENAI, aiProperties.getOpenai()));
        statuses.add(buildTavilyStatus());
        statuses.add(buildAiStatus(ProviderId.ANTHROPIC, aiProperties.getAnthropic()));
        statuses.add(buildAiStatus(ProviderId.GEMINI, aiProperties.getGemini()));
        statuses.add(buildDeprecatedGoogleSearchStatus());
        return statuses;
    }

    public ProviderCheckResult testConnection(String rawProviderId) {
        ProviderId providerId = ProviderId.fromSlug(rawProviderId);
        if (providerId == null) {
            throw new BadRequestException("Unknown provider id: " + rawProviderId);
        }

        if (providerId == ProviderId.GOOGLE_SEARCH) {
            return new ProviderCheckResult(
                    providerId.slug(),
                    false,
                    0L,
                    "Google Custom Search JSON API is closed to new customers and retires on January 1, 2027. Use Tavily Search instead."
            );
        }

        AiProvider aiProvider = aiProviders.get(providerId);
        if (aiProvider != null) {
            return aiProvider.testConnection();
        }

        SearchProvider searchProvider = searchProviders.get(providerId);
        if (searchProvider != null) {
            return searchProvider.testConnection();
        }

        return new ProviderCheckResult(
                providerId.slug(),
                false,
                0L,
                providerId.getDisplayName() + " integration is planned for Day 5."
        );
    }

    private ProviderStatusResponse buildAiStatus(ProviderId id, AiProperties.ProviderConfig config) {
        AiProvider provider = aiProviders.get(id);
        boolean configured = provider != null ? provider.isConfigured() : config.hasApiKey();
        boolean available = provider != null;
        String defaultModel = provider != null ? provider.defaultModel() : config.getModel();

        String message;
        if (!available) {
            message = configured
                    ? "Key set; provider adapter scheduled for Day 5."
                    : "Not configured (Day 5 planned).";
        } else if (configured) {
            message = "Configured";
        } else {
            message = "Not configured";
        }

        return new ProviderStatusResponse(
                id.slug(),
                id.getDisplayName(),
                id.getKind(),
                configured,
                available,
                defaultModel,
                message
        );
    }

    private ProviderStatusResponse buildTavilyStatus() {
        SearchProvider provider = searchProviders.get(ProviderId.TAVILY_SEARCH);
        boolean configured = provider != null
                ? provider.isConfigured()
                : searchProperties.getTavily().isConfigured();
        boolean available = provider != null;

        String message;
        if (!available) {
            message = "Tavily Search adapter unavailable.";
        } else {
            message = configured ? "Configured" : "Not configured";
        }

        return new ProviderStatusResponse(
                ProviderId.TAVILY_SEARCH.slug(),
                ProviderId.TAVILY_SEARCH.getDisplayName(),
                ProviderId.TAVILY_SEARCH.getKind(),
                configured,
                available,
                "",
                message
        );
    }

    private ProviderStatusResponse buildDeprecatedGoogleSearchStatus() {
        return new ProviderStatusResponse(
                ProviderId.GOOGLE_SEARCH.slug(),
                ProviderId.GOOGLE_SEARCH.getDisplayName(),
                ProviderId.GOOGLE_SEARCH.getKind(),
                false,
                false,
                "",
                "Deprecated \u2013 API closed to new customers; retires January 1, 2027."
        );
    }
}
