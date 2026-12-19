package com.quillora.search;

import com.quillora.config.SearchProperties;
import com.quillora.exception.BadRequestException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class GoogleCustomSearchProviderTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Test
    void parsesGoogleCustomSearchResultsAndReportsNotConfiguredWhenMissing() {
        SearchProperties emptyProps = new SearchProperties();
        GoogleCustomSearchProvider unconfigured = new GoogleCustomSearchProvider(emptyProps, jsonMapper);
        assertFalse(unconfigured.isConfigured());
        assertThrows(BadRequestException.class, () -> unconfigured.search("java collections", 3));

        SearchProperties props = new SearchProperties();
        props.getGoogle().setApiKey("g-key-secret");
        props.getGoogle().setEngineId("cx-engine");
        props.getGoogle().setBaseUrl("https://www.googleapis.com/customsearch/v1");

        RestClient.Builder builder = RestClient.builder().baseUrl("https://www.googleapis.com/customsearch/v1");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo(containsString("cx=cx-engine")))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        """
                        {
                          "items": [
                            {
                              "link": "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Collection.html",
                              "title": "Collection (Java SE 21)",
                              "snippet": "The root interface in the collection hierarchy.",
                              "displayLink": "docs.oracle.com"
                            }
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));

        GoogleCustomSearchProvider provider = new GoogleCustomSearchProvider(props, jsonMapper, builder.build());
        assertTrue(provider.isConfigured());
        List<SearchResult> results = provider.search("java collections", 3);
        assertEquals(1, results.size());
        assertEquals("docs.oracle.com", results.get(0).displayLink());
        server.verify();
    }
}
