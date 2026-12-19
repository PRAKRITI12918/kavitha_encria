package com.quillora.service;

import com.quillora.config.ResearchSafetyProperties;
import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchSource;
import com.quillora.model.SourceFetchStatus;
import com.quillora.model.SourceType;
import com.quillora.repository.ResearchSourceRepository;
import com.quillora.search.HtmlContentExtractor;
import com.quillora.search.SafeWebFetcher;
import com.quillora.search.SearchResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SourceServiceTest {

    @Mock
    private ResearchSourceRepository sourceRepository;

    @Mock
    private SafeWebFetcher webFetcher;

    private SourceService sourceService;

    @BeforeEach
    void setUp() {
        ResearchSafetyProperties props = new ResearchSafetyProperties();
        props.setMaxSourcesPerRun(3);
        sourceService = new SourceService(
                sourceRepository,
                webFetcher,
                new HtmlContentExtractor(props),
                props
        );
    }

    @Test
    void prioritizesOfficialDocsDeduplicatesAndLimitsSources() {
        ResearchProject project = new ResearchProject();
        project.setId("proj-1");
        project.setSeedUrls(List.of("https://myblog.example/java-notes?utm_source=rss"));

        when(webFetcher.canonicalizeAndValidateUrl(anyString())).thenAnswer(inv -> {
            String u = inv.getArgument(0);
            return u.replace("?utm_source=rss", "");
        });
        when(sourceRepository.findByProjectIdAndCanonicalUrl(anyString(), anyString())).thenReturn(Optional.empty());
        when(sourceRepository.findByProjectIdAndContentHash(anyString(), anyString())).thenReturn(Optional.empty());
        when(webFetcher.fetch(anyString())).thenAnswer(inv -> {
            String url = inv.getArgument(0);
            return new SafeWebFetcher.FetchedPage(
                    url,
                    url,
                    "text/html",
                    "<html><head><title>Doc</title></head><body><main><p>Content from " + url + "</p></main></body></html>"
            );
        });
        when(sourceRepository.save(any(ResearchSource.class))).thenAnswer(inv -> inv.getArgument(0));

        List<SearchResult> results = List.of(
                new SearchResult("https://random.example/post", "Random", "", "random.example"),
                new SearchResult("https://docs.oracle.com/en/java/javase/21/docs/api/collection.html", "Oracle Docs", "", "docs.oracle.com")
        );

        List<ResearchSource> collected = sourceService.collectSourcesForProject(project, results, () -> false);
        assertEquals(3, collected.size());
        assertEquals(SourceType.OFFICIAL_DOCS, collected.get(0).getSourceType());
        assertEquals("docs.oracle.com", collected.get(0).getDomain());
        assertEquals(SourceFetchStatus.FETCHED, collected.get(0).getFetchStatus());
    }
}
