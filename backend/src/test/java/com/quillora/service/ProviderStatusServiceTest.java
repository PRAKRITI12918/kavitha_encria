package com.quillora.service;

import com.quillora.ai.provider.AiProvider;
import com.quillora.ai.provider.ProviderCheckResult;
import com.quillora.ai.provider.ProviderId;
import com.quillora.config.AiProperties;
import com.quillora.config.SearchProperties;
import com.quillora.dto.ProviderStatusResponse;
import com.quillora.exception.BadRequestException;
import com.quillora.search.SearchProvider;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ProviderStatusServiceTest {

    @Test
    void listsAllExpectedProvidersIncludingActiveTavilyAndDeprecatedGoogleWithoutSecrets() {
        AiProvider openAi = mock(AiProvider.class);
        when(openAi.id()).thenReturn(ProviderId.OPENAI);
        when(openAi.isConfigured()).thenReturn(false);
        when(openAi.defaultModel()).thenReturn("gpt-4.1-mini");

        SearchProvider tavily = mock(SearchProvider.class);
        when(tavily.id()).thenReturn(ProviderId.TAVILY_SEARCH);
        when(tavily.isConfigured()).thenReturn(true);

        AiProperties aiProperties = new AiProperties();
        aiProperties.getAnthropic().setModel("claude-sonnet-4-20250514");
        aiProperties.getGemini().setModel("gemini-2.5-flash");
        SearchProperties searchProperties = new SearchProperties();

        ProviderStatusService service = new ProviderStatusService(
                List.of(openAi),
                List.of(tavily),
                aiProperties,
                searchProperties
        );

        List<ProviderStatusResponse> statuses = service.listStatuses();
        assertEquals(5, statuses.size());
        assertEquals("openai", statuses.get(0).id());
        assertFalse(statuses.get(0).configured());
        assertTrue(statuses.get(0).available());
        assertEquals("Not configured", statuses.get(0).statusMessage());

        assertEquals("tavily_search", statuses.get(1).id());
        assertEquals("Tavily Search", statuses.get(1).displayName());
        assertTrue(statuses.get(1).configured());
        assertTrue(statuses.get(1).available());
        assertEquals("Configured", statuses.get(1).statusMessage());

        assertEquals("anthropic", statuses.get(2).id());
        assertFalse(statuses.get(2).available());
        assertEquals("gemini", statuses.get(3).id());
        assertFalse(statuses.get(3).available());

        assertEquals("google_search", statuses.get(4).id());
        assertFalse(statuses.get(4).configured());
        assertFalse(statuses.get(4).available());
        assertTrue(statuses.get(4).statusMessage().contains("Deprecated"));
        assertTrue(statuses.get(4).statusMessage().contains("January 1, 2027"));
    }

    @Test
    void delegatesConnectionTestToTavilyRejectsDeprecatedGoogleAndRejectsUnknownProvider() {
        AiProvider openAi = mock(AiProvider.class);
        when(openAi.id()).thenReturn(ProviderId.OPENAI);
        when(openAi.testConnection()).thenReturn(new ProviderCheckResult("openai", true, 42L, "Connected"));

        SearchProvider tavily = mock(SearchProvider.class);
        when(tavily.id()).thenReturn(ProviderId.TAVILY_SEARCH);
        when(tavily.testConnection()).thenReturn(new ProviderCheckResult("tavily_search", true, 55L, "Connected to Tavily Search (1 sample result)."));

        SearchProvider googleSearch = mock(SearchProvider.class);
        when(googleSearch.id()).thenReturn(ProviderId.GOOGLE_SEARCH);

        ProviderStatusService service = new ProviderStatusService(
                List.of(openAi),
                List.of(tavily, googleSearch),
                new AiProperties(),
                new SearchProperties()
        );

        ProviderCheckResult res = service.testConnection("openai");
        assertTrue(res.ok());
        verify(openAi).testConnection();

        ProviderCheckResult tavilyRes = service.testConnection("tavily_search");
        assertTrue(tavilyRes.ok());
        verify(tavily).testConnection();

        ProviderCheckResult googleRes = service.testConnection("google_search");
        assertFalse(googleRes.ok());
        assertTrue(googleRes.message().contains("January 1, 2027"));
        verify(googleSearch, never()).testConnection();

        ProviderCheckResult planned = service.testConnection("anthropic");
        assertFalse(planned.ok());
        assertTrue(planned.message().contains("Day 5"));

        assertThrows(BadRequestException.class, () -> service.testConnection("unknown-ai"));
    }
}
