package com.quillora.service;

import com.quillora.ai.prompt.PromptTemplateLoader;
import com.quillora.ai.provider.AiProvider;
import com.quillora.ai.provider.AiRequest;
import com.quillora.ai.provider.AiResponse;
import com.quillora.ai.provider.AiUsage;
import com.quillora.ai.provider.ProviderId;
import com.quillora.ai.tiptap.TiptapDocumentBuilder;
import com.quillora.config.ResearchSafetyProperties;
import com.quillora.dto.BlogResponse;
import com.quillora.dto.GenerateBlogRequest;
import com.quillora.dto.GenerationRunResponse;
import com.quillora.model.BlogStatus;
import com.quillora.model.GenerationRun;
import com.quillora.model.GenerationStatus;
import com.quillora.model.ResearchBrief;
import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchProjectStatus;
import com.quillora.model.ResearchSource;
import com.quillora.model.SourceFetchStatus;
import com.quillora.repository.GenerationRunRepository;
import com.quillora.repository.ResearchBriefRepository;
import com.quillora.repository.ResearchProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BlogGenerationServiceTest {

    @Mock
    private ResearchProjectRepository projectRepository;
    @Mock
    private ResearchBriefRepository briefRepository;
    @Mock
    private GenerationRunRepository runRepository;
    @Mock
    private SourceService sourceService;
    @Mock
    private WritingProfileService writingProfileService;
    @Mock
    private BlogService blogService;
    @Mock
    private ResearchOrchestratorService orchestratorService;
    @Mock
    private AiProvider aiProvider;
    @Mock
    private SpendGuardService spendGuardService;

    private BlogGenerationService service;

    @BeforeEach
    void setUp() {
        TiptapDocumentBuilder builder = new TiptapDocumentBuilder(JsonMapper.builder().build(), new TiptapContentProcessor());
        service = new BlogGenerationService(
                projectRepository,
                briefRepository,
                runRepository,
                sourceService,
                writingProfileService,
                blogService,
                orchestratorService,
                aiProvider,
                new PromptTemplateLoader(),
                builder,
                spendGuardService,
                new ResearchSafetyProperties(),
                Runnable::run
        );
    }

    @Test
    void generatesVoiceMatchedDraftAndSavesLinkedBlogIdOnProjectAndRun() {
        ResearchProject project = new ResearchProject();
        project.setId("proj-1");
        project.setTopic("Java Collections");
        project.setLatestBriefId("brief-1");
        project.setSeedThoughtIds(List.of("th-1"));

        ResearchBrief brief = new ResearchBrief();
        brief.setId("brief-1");
        brief.setProjectId("proj-1");
        brief.setRecommendedTitle("Java Collections Guide");
        brief.setExecutiveSummary("Summary");
        brief.setKeyFindings(List.of(new ResearchBrief.CitedClaim("f1", "List keeps order", List.of("src-1"), "Docs")));

        ResearchSource source = new ResearchSource();
        source.setId("src-1");
        source.setTitle("Oracle List");
        source.setDomain("docs.oracle.com");
        source.setCanonicalUrl("https://docs.oracle.com/list");
        source.setFetchStatus(SourceFetchStatus.FETCHED);
        source.setExtractedText("Ordered sequence");

        GenerationRun queued = new GenerationRun();
        queued.setId("run-gen-1");
        queued.setProjectId("proj-1");
        AtomicReference<GenerationRun> runStore = new AtomicReference<>(queued);

        when(orchestratorService.findProjectOrThrow("proj-1")).thenReturn(project);
        when(orchestratorService.createQueuedRun(any(), any(), anyString())).thenReturn(queued);
        when(orchestratorService.registerHandle("run-gen-1")).thenReturn(new ResearchOrchestratorService.CancellationHandle());
        when(orchestratorService.toRunResponse(any())).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            return new GenerationRunResponse(r.getId(), r.getProjectId(), r.getStage(), r.getStatus(), r.getProgressStep(),
                    r.getProgressPercent(), r.getProvider(), r.getModel(), r.getInputTokens(), r.getOutputTokens(),
                    r.getEstimatedCostUsd(), r.getErrorMessage(), r.getResultBriefId(), r.getResultBlogId(),
                    r.getStartedAt(), r.getFinishedAt(), r.getCreatedAt());
        });

        when(aiProvider.isConfigured()).thenReturn(true);
        when(aiProvider.defaultModel()).thenReturn("gpt-4.1-mini");
        when(briefRepository.findById("brief-1")).thenReturn(Optional.of(brief));
        when(projectRepository.findById("proj-1")).thenReturn(Optional.of(project));
        when(runRepository.findById("run-gen-1")).thenAnswer(inv -> Optional.ofNullable(runStore.get()));
        when(runRepository.save(any(GenerationRun.class))).thenAnswer(inv -> {
            GenerationRun r = inv.getArgument(0);
            runStore.set(r);
            return r;
        });
        when(sourceService.getProjectSources("proj-1")).thenReturn(List.of(source));
        when(writingProfileService.buildStyleDirectiveBlock()).thenReturn("Tone: Conversational");
        when(aiProvider.complete(any(AiRequest.class))).thenReturn(new AiResponse(
                """
                {
                  "title": "Java Collections Made Simple",
                  "introParagraphs": ["Welcome to collections."],
                  "sections": [
                    {
                      "headingLevel": 2,
                      "heading": "Why List Matters",
                      "blocks": [{"type": "paragraph", "language": "", "text": "Lists keep order.", "items": []}],
                      "sourceIds": ["src-1"]
                    }
                  ]
                }
                """,
                "gpt-4.1-mini",
                new AiUsage(600, 300, 0.0008)
        ));
        when(blogService.createDraftFromResearch(anyString(), any(), anyList(), anyList())).thenReturn(
                new BlogResponse("blog-99", "Java Collections Made Simple", Map.of("type", "doc"),
                        "text", "excerpt", 5, BlogStatus.DRAFT, List.of("src-1"), List.of("th-1"), 0L, Instant.now(), Instant.now())
        );

        service.startBlogGeneration("proj-1", new GenerateBlogRequest(null, null));

        verify(blogService).createDraftFromResearch(anyString(), any(), anyList(), anyList());
        assertEquals(GenerationStatus.COMPLETED, runStore.get().getStatus());
        assertEquals("blog-99", runStore.get().getResultBlogId());
        assertEquals(ResearchProjectStatus.DRAFT_READY, project.getStatus());
        assertEquals(List.of("blog-99"), project.getGeneratedBlogIds());
    }
}
