package com.quillora.search;

import com.quillora.ai.provider.ProviderCheckResult;
import com.quillora.ai.provider.ProviderId;
import com.quillora.config.ResearchSafetyProperties;
import com.quillora.config.SearchProperties;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.UpstreamServiceException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;

import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class TavilySearchProviderTest {

    private static final String TEST_SECRET = "tvly-secret-test-key-987654";

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    private SearchProperties configuredProperties() {
        SearchProperties props = new SearchProperties();
        props.getTavily().setApiKey(TEST_SECRET);
        props.getTavily().setBaseUrl("https://api.tavily.com");
        props.getTavily().setSearchDepth("basic");
        props.getTavily().setMaxResultsPerQuery(5);
        return props;
    }

    @Test
    void performsSuccessfulSearchWithBearerHeaderAndMapsResults() {
        SearchProperties props = configuredProperties();
        ResearchSafetyProperties safety = new ResearchSafetyProperties();
        safety.setMaxSourcesPerRun(6);

        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo(is("https://api.tavily.com/search")))
                .andExpect(requestTo(not(containsString(TEST_SECRET))))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + TEST_SECRET))
                .andExpect(jsonPath("$.query").value("java collections framework"))
                .andExpect(jsonPath("$.search_depth").value("basic"))
                .andExpect(jsonPath("$.max_results").value(3))
                .andExpect(jsonPath("$.include_raw_content").value(false))
                .andExpect(jsonPath("$.include_images").value(false))
                .andRespond(withSuccess(
                        """
                        {
                          "query": "java collections framework",
                          "results": [
                            {
                              "title": "Lesson: Introduction to Collections",
                              "url": "https://docs.oracle.com/javase/tutorial/collections/intro/index.html",
                              "content": "A collections framework is a unified architecture for representing collections.",
                              "score": 0.98
                            },
                            {
                              "title": "Ignore non-http link",
                              "url": "javascript:alert(1)",
                              "content": "bad"
                            }
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));

        TavilySearchProvider provider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                builder.build(),
                millis -> {}
        );

        assertEquals(ProviderId.TAVILY_SEARCH, provider.id());
        assertTrue(provider.isConfigured());

        List<SearchResult> results = provider.search("  java collections framework  ", 3);
        assertEquals(1, results.size());
        assertEquals("https://docs.oracle.com/javase/tutorial/collections/intro/index.html", results.get(0).url());
        assertEquals("Lesson: Introduction to Collections", results.get(0).title());
        assertEquals("A collections framework is a unified architecture for representing collections.", results.get(0).snippet());
        assertEquals("docs.oracle.com", results.get(0).displayLink());
        server.verify();
    }

    @Test
    void handlesMissingApiKeySafelyWithoutUpstreamCall() {
        SearchProperties emptyProps = new SearchProperties();
        ResearchSafetyProperties safety = new ResearchSafetyProperties();
        TavilySearchProvider unconfigured = new TavilySearchProvider(emptyProps, safety, jsonMapper);

        assertFalse(unconfigured.isConfigured());
        BadRequestException thrown = assertThrows(
                BadRequestException.class,
                () -> unconfigured.search("java collections", 3)
        );
        assertTrue(thrown.getMessage().contains("TAVILY_API_KEY"));

        ProviderCheckResult check = unconfigured.testConnection();
        assertEquals("tavily_search", check.providerId());
        assertFalse(check.ok());
        assertTrue(check.message().contains("not configured"));
    }

    @Test
    void handlesInvalidApiKeyWithoutRetriesOrSecretLeakage() {
        SearchProperties props = configuredProperties();
        ResearchSafetyProperties safety = new ResearchSafetyProperties();
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo("https://api.tavily.com/search"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + TEST_SECRET))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .body("{\"error\":\"Invalid key " + TEST_SECRET + "\"}")
                        .contentType(MediaType.APPLICATION_JSON));

        List<Long> sleepCalls = new ArrayList<>();
        TavilySearchProvider provider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                builder.build(),
                sleepCalls::add
        );

        UpstreamServiceException ex = assertThrows(
                UpstreamServiceException.class,
                () -> provider.search("java collections", 2)
        );
        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatus());
        assertTrue(ex.getMessage().contains("authentication failed"));
        assertFalse(ex.getMessage().contains(TEST_SECRET));
        assertTrue(sleepCalls.isEmpty());
        assertFalse(props.getTavily().toString().contains(TEST_SECRET));
        server.verify();
    }

    @Test
    void retriesRateLimitsWithBackoffAndRecovers() {
        SearchProperties props = configuredProperties();
        ResearchSafetyProperties safety = new ResearchSafetyProperties();
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        HttpHeaders rateHeaders = new HttpHeaders();
        rateHeaders.set(HttpHeaders.RETRY_AFTER, "1");

        server.expect(requestTo("https://api.tavily.com/search"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).headers(rateHeaders));
        server.expect(requestTo("https://api.tavily.com/search"))
                .andRespond(withSuccess(
                        """
                        {
                          "results": [
                            {
                              "title": "ArrayList (Java SE 21)",
                              "url": "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/ArrayList.html",
                              "content": "Resizable-array implementation of the List interface."
                            }
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));

        List<Long> delays = new ArrayList<>();
        TavilySearchProvider provider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                builder.build(),
                delays::add
        );

        List<SearchResult> results = provider.search("ArrayList java", 2);
        assertEquals(1, results.size());
        assertEquals(1, delays.size());
        assertEquals(1000L, delays.get(0));
        server.verify();
    }

    @Test
    void throwsTooManyRequestsWhenRateLimitRetriesExhaustedAndHandlesServerErrors() {
        SearchProperties props = configuredProperties();
        ResearchSafetyProperties safety = new ResearchSafetyProperties();
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        // 1 initial attempt + 2 retries = 3 requests returning 429
        server.expect(requestTo("https://api.tavily.com/search"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        server.expect(requestTo("https://api.tavily.com/search"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        server.expect(requestTo("https://api.tavily.com/search"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        List<Long> delays = new ArrayList<>();
        TavilySearchProvider provider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                builder.build(),
                delays::add
        );

        UpstreamServiceException rateEx = assertThrows(
                UpstreamServiceException.class,
                () -> provider.search("java map", 2)
        );
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, rateEx.getStatus());
        assertEquals(2, delays.size());
        server.verify();

        // Upstream 500 error (non-retryable)
        RestClient.Builder errBuilder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer errServer = MockRestServiceServer.bindTo(errBuilder).build();
        errServer.expect(requestTo("https://api.tavily.com/search"))
                .andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR));

        TavilySearchProvider errProvider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                errBuilder.build(),
                millis -> {}
        );
        UpstreamServiceException serverEx = assertThrows(
                UpstreamServiceException.class,
                () -> errProvider.search("java set", 2)
        );
        assertEquals(HttpStatus.BAD_GATEWAY, serverEx.getStatus());
        errServer.verify();
    }

    @Test
    void enforcesMaxResultsAndSafetyCapAcrossRequestAndResponse() {
        SearchProperties props = configuredProperties();
        props.getTavily().setMaxResultsPerQuery(5);
        ResearchSafetyProperties safety = new ResearchSafetyProperties();
        safety.setMaxSourcesPerRun(2);

        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo("https://api.tavily.com/search"))
                .andExpect(jsonPath("$.max_results").value(2))
                .andRespond(withSuccess(
                        """
                        {
                          "results": [
                            {"title": "One", "url": "https://example.com/1", "content": "One"},
                            {"title": "Two", "url": "https://example.com/2", "content": "Two"},
                            {"title": "Three", "url": "https://example.com/3", "content": "Three"}
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));

        TavilySearchProvider provider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                builder.build(),
                millis -> {}
        );

        List<SearchResult> results = provider.search("java generics", 10);
        assertEquals(2, results.size());
        assertEquals("https://example.com/1", results.get(0).url());
        assertEquals("https://example.com/2", results.get(1).url());
        server.verify();
    }

    @Test
    void testConnectionReportsHealthyAndMapsTimeoutsWithoutLeakingKey() {
        SearchProperties props = configuredProperties();
        ResearchSafetyProperties safety = new ResearchSafetyProperties();

        RestClient.Builder okBuilder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer okServer = MockRestServiceServer.bindTo(okBuilder).build();
        okServer.expect(requestTo("https://api.tavily.com/search"))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer " + TEST_SECRET))
                .andExpect(jsonPath("$.max_results").value(1))
                .andRespond(withSuccess(
                        """
                        {"results": [{"title": "Java", "url": "https://docs.oracle.com", "content": "Docs"}]}
                        """,
                        MediaType.APPLICATION_JSON
                ));

        TavilySearchProvider okProvider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                okBuilder.build(),
                millis -> {}
        );
        ProviderCheckResult okResult = okProvider.testConnection();
        assertTrue(okResult.ok());
        assertEquals("tavily_search", okResult.providerId());
        assertTrue(okResult.message().contains("Tavily Search"));
        assertFalse(okResult.message().contains(TEST_SECRET));
        okServer.verify();

        // Timeout handling during testConnection
        RestClient.Builder timeoutBuilder = RestClient.builder().baseUrl("https://api.tavily.com");
        MockRestServiceServer timeoutServer = MockRestServiceServer.bindTo(timeoutBuilder).build();
        timeoutServer.expect(requestTo("https://api.tavily.com/search"))
                .andRespond(request -> {
                    throw new ResourceAccessException("Read timed out");
                });

        TavilySearchProvider timeoutProvider = new TavilySearchProvider(
                props,
                safety,
                jsonMapper,
                timeoutBuilder.build(),
                millis -> {}
        );
        ProviderCheckResult timeoutCheck = timeoutProvider.testConnection();
        assertFalse(timeoutCheck.ok());
        assertTrue(timeoutCheck.message().contains("timed out"));
        assertFalse(timeoutCheck.message().contains(TEST_SECRET));
        timeoutServer.verify();
    }
}
