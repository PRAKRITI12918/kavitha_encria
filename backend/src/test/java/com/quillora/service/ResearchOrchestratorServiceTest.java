package com.quillora.service;

import com.quillora.ai.provider.AiProvider;
import com.quillora.ai.provider.AiUsage;
import com.quillora.ai.provider.ProviderId;
import com.quillora.config.ResearchSafetyProperties;
import com.quillora.dto.GenerationRunResponse;
import com.quillora.dto.ResearchProjectCreateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.model.GenerationRun;
import com.quillora.model.GenerationStatus;
import com.quillora.model.ResearchBrief;
import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchProjectStatus;
import com.quillora.model.ResearchSource;
import com.quillora.repository.GenerationRunRepository;
import com.quillora.repository.ResearchBriefRepository;
import com.quillora.repository.ResearchProjectRepository;
import com.quillora.repository.ResearchSourceRepository;
import com.quillora.repository.ThoughtRepository;
import com.quillora.search.SafeWebFetcher;
import com.quillora.search.SearchProvider;
import com.quillora.search.SearchResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ResearchOrchestratorServiceTest {

    @Mock
    private ResearchProjectRepository projectRepository;

    @Mock
    private ResearchSourceRepository sourceRepository;

    @Mock
    private ResearchBriefRepository briefRepository;

    @Mock
    private GenerationRunRepository runRepository;

    @Mock
    private ThoughtRepository thoughtRepository;

    @Mock
    private SourceService sourceService;

    @Mock
    private ResearchBriefService briefService;

    @Mock
    private SearchProvider searchProvider;

    @Mock
    private AiProvider aiProvider;

    @Mock
    private SpendGuardService spendGuardService;

    @Mock
    private SafeWebFetcher webFetcher;

    private ResearchOrchestratorService orchestrator;

    @BeforeEach
    void setUp() {
        orchestrator = new ResearchOrchestratorService(
                projectRepository,
                sourceRepository,
                briefRepository,
                runRepository,
                thoughtRepository,
                sourceService,
                briefService,
                searchProvider,
                aiProvider,
                spendGuardService,
                webFetcher,
                new ResearchSafetyProperties(),
                Runnable::run
        );
    }

    @Test
    void runsEndToEndDiscoveryJobAndUpdatesProjectAndRunMetrics() {
        ResearchProject project = new ResearchProject();
        project.setId("proj-1");
        project.setTopic("Java Collections");
        project.setSeedUrls(List.of("https://docs.oracle.com/collections"));

        when(projectRepository.findById("proj-1")).thenReturn(Optional.of(project));
        when(projectRepository.save(any(ResearchProject.class))).thenAnswer(inv -> inv.getArgument(0));
        when(aiProvider.id()).thenReturn(ProviderId.OPENAI);
        when(aiProvider.isConfigured()).thenReturn(true);
        when(aiProvider.defaultModel()).thenReturn("gpt-4.1-mini");
        when(searchProvider.isConfigured()).thenReturn(true);
        when(searchProvider.search(anyString(), anyInt())).thenReturn(List.of(
                new SearchResult("https://docs.oracle.com/collections", "Oracle Docs", "Snippet", "docs.oracle.com")
        ));

        java.util.concurrent.atomic.AtomicReference<GenerationRun> latestRun = new java.util.concurrent.atomic.AtomicReference<>();
        when(runRepository.save(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            if (r.getId() == null) r.setId("run-1");
            latestRun.set(r);
            return r;
        });
        when(runRepository.findById("run-1")).thenAnswer(inv -> Optional.ofNullable(latestRun.get()));

        ResearchSource source = new ResearchSource();
        source.setId("src-1");
        when(sourceService.getProjectSources("proj-1")).thenReturn(List.of(source));

        ResearchBrief brief = new ResearchBrief();
        brief.setId("brief-1");
        when(briefService.analyzeAndCreateBrief(any(), anyList(), anyString()))
                .thenReturn(new ResearchBriefService.BriefAnalysisOutcome(brief, new AiUsage(400, 200, 0.0005)));

        GenerationRunResponse initialResponse = orchestrator.startDiscovery("proj-1");
        assertEquals("run-1", initialResponse.id());
        GenerationRunResponse completed = orchestrator.getRun("run-1");
        assertEquals(GenerationStatus.COMPLETED, completed.status());
        assertEquals(ResearchProjectStatus.BRIEF_READY, project.getStatus());
        assertEquals("brief-1", project.getLatestBriefId());
        assertEquals(400, completed.inputTokens());
        assertEquals(200, completed.outputTokens());
        verify(sourceService).collectSourcesForProject(
                eq(project),
                argThat(list -> list.size() == 2
                        && "https://docs.oracle.com/collections".equals(list.get(0).url())),
                any()
        );
    }

    @Test
    void rejectsDiscoveryWhenOpenAiIsNotConfigured() {
        ResearchProject project = new ResearchProject();
        project.setId("proj-2");
        project.setTopic("Java Streams");
        when(projectRepository.findById("proj-2")).thenReturn(Optional.of(project));
        when(aiProvider.isConfigured()).thenReturn(false);

        assertThrows(BadRequestException.class, () -> orchestrator.startDiscovery("proj-2"));
    }

    @Test
    void rejectsDiscoveryWhenTavilySearchAndSeedMaterialsAreMissing() {
        ResearchProject project = new ResearchProject();
        project.setId("proj-3");
        project.setTopic("Java Virtual Threads");
        when(projectRepository.findById("proj-3")).thenReturn(Optional.of(project));
        when(aiProvider.isConfigured()).thenReturn(true);
        when(searchProvider.isConfigured()).thenReturn(false);

        BadRequestException ex = assertThrows(BadRequestException.class, () -> orchestrator.startDiscovery("proj-3"));
        assertEquals(
                "Tavily Search is not configured and no seed URLs or notes were provided. Add links/notes or configure TAVILY_API_KEY.",
                ex.getMessage()
        );
    }

    @Test
    void createsProjectWithTrimmedFields() {
        when(projectRepository.save(any(ResearchProject.class))).thenAnswer(inv -> {
            ResearchProject p = inv.getArgument(0);
            p.setId("proj-new");
            return p;
        });
        when(sourceService.getProjectSources("proj-new")).thenReturn(List.of());
        when(briefRepository.findTopByProjectIdOrderByCreatedAtDesc("proj-new")).thenReturn(Optional.empty());
        when(runRepository.findByProjectIdOrderByCreatedAtDesc("proj-new")).thenReturn(List.of());

        var detail = orchestrator.createProject(new ResearchProjectCreateRequest(
                "  Java Streams  ",
                "Know loops",
                "Compare map vs flatMap",
                List.of(),
                List.of(),
                List.of("DOCS.ORACLE.COM")
        ));
        assertEquals("Java Streams", detail.topic());
        assertEquals(List.of("docs.oracle.com"), detail.preferredDomains());
    }
}
