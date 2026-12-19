package com.quillora.ai.provider;

import com.quillora.config.AiProperties;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.UpstreamServiceException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.ExpectedCount.times;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class OpenAiProviderTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    private OpenAiProvider buildProvider(String apiKey, MockRestServiceServerHolder serverHolder, AtomicInteger sleepCalls) {
        AiProperties properties = new AiProperties();
        properties.getOpenai().setApiKey(apiKey);
        properties.getOpenai().setModel("gpt-4.1-mini");
        properties.getOpenai().setBaseUrl("https://api.openai.com/v1");
        properties.getOpenai().setInputCostPer1mTokens(0.40);
        properties.getOpenai().setOutputCostPer1mTokens(1.60);

        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com/v1");
        serverHolder.server = MockRestServiceServer.bindTo(builder).build();

        return new OpenAiProvider(properties, jsonMapper, builder.build(), ms -> sleepCalls.incrementAndGet());
    }

    private static final class MockRestServiceServerHolder {
        MockRestServiceServer server;
    }

    @Test
    void returnsNotConfiguredWithoutCallingRemoteWhenKeyMissing() {
        MockRestServiceServerHolder holder = new MockRestServiceServerHolder();
        OpenAiProvider provider = buildProvider("", holder, new AtomicInteger());

        assertFalse(provider.isConfigured());
        ProviderCheckResult check = provider.testConnection();
        assertFalse(check.ok());
        assertTrue(check.message().contains("not configured"));

        assertThrows(BadRequestException.class, () -> provider.complete(
                new AiRequest("sys", "usr", null, null, null, 500, 0.2)
        ));
    }

    @Test
    void testsConnectionWithBearerHeaderWithoutLeakingKey() {
        MockRestServiceServerHolder holder = new MockRestServiceServerHolder();
        OpenAiProvider provider = buildProvider("sk-test-placeholder", holder, new AtomicInteger());

        holder.server.expect(requestTo("https://api.openai.com/v1/models/gpt-4.1-mini"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer sk-test-placeholder"))
                .andRespond(withSuccess("{\"id\":\"gpt-4.1-mini\"}", MediaType.APPLICATION_JSON));

        ProviderCheckResult result = provider.testConnection();
        assertTrue(result.ok());
        assertEquals("openai", result.providerId());
        assertFalse(result.message().contains("sk-test-placeholder"));
        holder.server.verify();
    }

    @Test
    void retriesRateLimitAndParsesTokensAndCost() {
        MockRestServiceServerHolder holder = new MockRestServiceServerHolder();
        AtomicInteger sleeps = new AtomicInteger();
        OpenAiProvider provider = buildProvider("sk-test-placeholder", holder, sleeps);

        holder.server.expect(times(1), requestTo("https://api.openai.com/v1/chat/completions"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        holder.server.expect(times(1), requestTo("https://api.openai.com/v1/chat/completions"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess(
                        """
                        {
                          "model": "gpt-4.1-mini",
                          "choices": [{"message": {"content": "{\\"summary\\":\\"ok\\"}"}}],
                          "usage": {"prompt_tokens": 1000, "completion_tokens": 500}
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));

        AiResponse response = provider.complete(new AiRequest(
                "system prompt",
                "user prompt",
                null,
                "brief_schema",
                Map.of("type", "object"),
                1200,
                0.2
        ));

        assertEquals(1, sleeps.get());
        assertEquals("gpt-4.1-mini", response.model());
        assertEquals("{\"summary\":\"ok\"}", response.content());
        assertEquals(1000, response.usage().inputTokens());
        assertEquals(500, response.usage().outputTokens());
        assertEquals(0.0012, response.usage().estimatedCostUsd(), 0.000001);
        holder.server.verify();
    }

    @Test
    void throwsUpstreamExceptionOnAuthFailureWithoutExposingSecret() {
        MockRestServiceServerHolder holder = new MockRestServiceServerHolder();
        OpenAiProvider provider = buildProvider("sk-secret-value", holder, new AtomicInteger());

        holder.server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        UpstreamServiceException ex = assertThrows(UpstreamServiceException.class, () -> provider.complete(
                new AiRequest("sys", "usr", null, null, null, 200, 0.2)
        ));
        assertFalse(ex.getMessage().contains("sk-secret-value"));
        holder.server.verify();
    }
}
