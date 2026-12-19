package com.quillora.service;

import com.quillora.ai.prompt.PromptTemplateLoader;
import com.quillora.ai.provider.AiProvider;
import com.quillora.ai.provider.AiRequest;
import com.quillora.ai.provider.AiResponse;
import com.quillora.ai.tiptap.TiptapDocumentBuilder;
import com.quillora.config.ResearchSafetyProperties;
import com.quillora.dto.BlogResponse;
import com.quillora.dto.GenerateBlogRequest;
import com.quillora.dto.GenerationRunResponse;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.ResourceNotFoundException;
import com.quillora.model.GenerationRun;
import com.quillora.model.GenerationStage;
import com.quillora.model.GenerationStatus;
import com.quillora.model.ResearchBrief;
import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchProjectStatus;
import com.quillora.model.ResearchSource;
import com.quillora.model.SourceFetchStatus;
import com.quillora.repository.GenerationRunRepository;
import com.quillora.repository.ResearchBriefRepository;
import com.quillora.repository.ResearchProjectRepository;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class BlogGenerationService {

    private static final String SYSTEM_TEMPLATE = "prompts/v1/generate-outline-draft.system.txt";
    private static final String USER_TEMPLATE = "prompts/v1/generate-outline-draft.user.txt";

    private final ResearchProjectRepository projectRepository;
    private final ResearchBriefRepository briefRepository;
    private final GenerationRunRepository runRepository;
    private final SourceService sourceService;
    private final WritingProfileService writingProfileService;
    private final BlogService blogService;
    private final ResearchOrchestratorService orchestratorService;
    private final AiProvider aiProvider;
    private final PromptTemplateLoader promptLoader;
    private final TiptapDocumentBuilder tiptapBuilder;
    private final SpendGuardService spendGuardService;
    private final ResearchSafetyProperties safetyProperties;
    private final TaskExecutor taskExecutor;

    public BlogGenerationService(
            ResearchProjectRepository projectRepository,
            ResearchBriefRepository briefRepository,
            GenerationRunRepository runRepository,
            SourceService sourceService,
            WritingProfileService writingProfileService,
            BlogService blogService,
            ResearchOrchestratorService orchestratorService,
            AiProvider aiProvider,
            PromptTemplateLoader promptLoader,
            TiptapDocumentBuilder tiptapBuilder,
            SpendGuardService spendGuardService,
            ResearchSafetyProperties safetyProperties,
            @Qualifier("researchTaskExecutor") TaskExecutor taskExecutor
    ) {
        this.projectRepository = projectRepository;
        this.briefRepository = briefRepository;
        this.runRepository = runRepository;
        this.sourceService = sourceService;
        this.writingProfileService = writingProfileService;
        this.blogService = blogService;
        this.orchestratorService = orchestratorService;
        this.aiProvider = aiProvider;
        this.promptLoader = promptLoader;
        this.tiptapBuilder = tiptapBuilder;
        this.spendGuardService = spendGuardService;
        this.safetyProperties = safetyProperties;
        this.taskExecutor = taskExecutor;
    }

    public GenerationRunResponse startBlogGeneration(String projectId, GenerateBlogRequest request) {
        ResearchProject project = orchestratorService.findProjectOrThrow(projectId);
        orchestratorService.ensureNoActiveRun(project);

        if (!aiProvider.isConfigured()) {
            throw new BadRequestException("OpenAI API key is not configured. Set OPENAI_API_KEY before generating a blog draft.");
        }
        if (project.getLatestBriefId() == null || project.getLatestBriefId().isBlank()) {
            throw new BadRequestException("Run research discovery first so a verified research brief exists.");
        }
        briefRepository.findById(project.getLatestBriefId())
                .orElseThrow(() -> new ResourceNotFoundException("Research brief not found: " + project.getLatestBriefId()));

        spendGuardService.checkDailyBudget();

        GenerationRun run = orchestratorService.createQueuedRun(
                project,
                GenerationStage.GENERATE_BLOG,
                aiProvider.defaultModel()
        );
        project.setStatus(ResearchProjectStatus.GENERATING_DRAFT);
        project.setActiveRunId(run.getId());
        project.setLastError(null);
        projectRepository.save(project);

        ResearchOrchestratorService.CancellationHandle handle = orchestratorService.registerHandle(run.getId());
        taskExecutor.execute(() -> executeGenerateJob(projectId, run.getId(), request, handle));
        return orchestratorService.toRunResponse(run);
    }

    void executeGenerateJob(
            String projectId,
            String runId,
            GenerateBlogRequest request,
            ResearchOrchestratorService.CancellationHandle handle
    ) {
        try {
            ResearchProject project = projectRepository.findById(projectId).orElse(null);
            GenerationRun run = runRepository.findById(runId).orElse(null);
            if (project == null || run == null || project.getLatestBriefId() == null) {
                return;
            }
            ResearchBrief brief = briefRepository.findById(project.getLatestBriefId()).orElse(null);
            if (brief == null) {
                return;
            }

            run.setStatus(GenerationStatus.RUNNING);
            run.setStartedAt(Instant.now());
            run.setProgressStep("Applying writing voice profile and generating cited draft");
            run.setProgressPercent(35);
            runRepository.save(run);

            if (handle.isCancelled()) {
                markCancelled(project, run);
                return;
            }

            List<ResearchSource> allSources = sourceService.getProjectSources(projectId).stream()
                    .filter(s -> s.getFetchStatus() == SourceFetchStatus.FETCHED && s.getId() != null)
                    .toList();
            Map<String, ResearchSource> verifiedSourcesById = new LinkedHashMap<>();
            for (ResearchSource s : allSources) {
                verifiedSourcesById.put(s.getId(), s);
            }

            String systemPrompt = promptLoader.load(SYSTEM_TEMPLATE);
            String userPrompt = promptLoader.render(USER_TEMPLATE, Map.of(
                    "topic", PromptTemplateLoader.sanitizeUntrustedText(project.getTopic()),
                    "styleDirectives", writingProfileService.buildStyleDirectiveBlock(),
                    "recommendedTitle", resolveTargetTitle(request, brief, project),
                    "executiveSummary", brief.getExecutiveSummary(),
                    "verifiedFindingsBlock", formatFindings(brief),
                    "outlineBlock", formatOutline(brief),
                    "sourcesBlock", formatSourceExcerpts(allSources),
                    "customFocusNotes", (request != null && request.customFocusNotes() != null && !request.customFocusNotes().isBlank())
                            ? request.customFocusNotes().trim()
                            : "None."
            ));

            AiResponse aiResponse = aiProvider.complete(new AiRequest(
                    systemPrompt,
                    userPrompt,
                    aiProvider.defaultModel(),
                    "blog_draft_v1",
                    draftJsonSchema(),
                    safetyProperties.getMaxDraftOutputTokens(),
                    0.4
            ));

            if (handle.isCancelled()) {
                markCancelled(project, run);
                return;
            }

            spendGuardService.checkRunBudget(aiResponse.usage().estimatedCostUsd());

            run.setProgressStep("Building canonical Tiptap document and saving draft");
            run.setProgressPercent(85);
            runRepository.save(run);

            String fallbackTitle = resolveTargetTitle(request, brief, project);
            TiptapDocumentBuilder.BuiltDraftDocument built = tiptapBuilder.buildFromStructuredJson(
                    aiResponse.content(),
                    fallbackTitle,
                    verifiedSourcesById
            );

            String finalTitle = (request != null && request.titleOverride() != null && !request.titleOverride().isBlank())
                    ? request.titleOverride().trim()
                    : built.title();

            BlogResponse savedDraft = blogService.createDraftFromResearch(
                    finalTitle,
                    built.contentJson(),
                    built.citedSourceIds(),
                    project.getSeedThoughtIds()
            );

            if (!project.getGeneratedBlogIds().contains(savedDraft.id())) {
                project.getGeneratedBlogIds().add(savedDraft.id());
            }
            project.setStatus(ResearchProjectStatus.DRAFT_READY);
            project.setActiveRunId(null);
            project.setLastError(null);
            projectRepository.save(project);

            run.setStatus(GenerationStatus.COMPLETED);
            run.setProgressStep("Draft saved to Writing Library");
            run.setProgressPercent(100);
            run.setInputTokens(aiResponse.usage().inputTokens());
            run.setOutputTokens(aiResponse.usage().outputTokens());
            run.setEstimatedCostUsd(aiResponse.usage().estimatedCostUsd());
            run.setResultBriefId(brief.getId());
            run.setResultBlogId(savedDraft.id());
            run.setFinishedAt(Instant.now());
            runRepository.save(run);
        } catch (Exception ex) {
            GenerationRun run = runRepository.findById(runId).orElse(null);
            ResearchProject project = projectRepository.findById(projectId).orElse(null);
            if (handle.isCancelled()) {
                if (project != null && run != null) {
                    markCancelled(project, run);
                }
            } else {
                if (run != null) {
                    run.setStatus(GenerationStatus.FAILED);
                    run.setErrorMessage(ex.getMessage() != null ? ex.getMessage() : "Draft generation failed");
                    run.setFinishedAt(Instant.now());
                    runRepository.save(run);
                }
                if (project != null) {
                    project.setStatus(ResearchProjectStatus.BRIEF_READY);
                    project.setActiveRunId(null);
                    project.setLastError(ex.getMessage());
                    projectRepository.save(project);
                }
            }
        } finally {
            orchestratorService.releaseHandle(runId);
        }
    }

    private void markCancelled(ResearchProject project, GenerationRun run) {
        run.setStatus(GenerationStatus.CANCELLED);
        run.setProgressStep("Cancelled");
        run.setFinishedAt(Instant.now());
        runRepository.save(run);

        project.setActiveRunId(null);
        project.setStatus(ResearchProjectStatus.BRIEF_READY);
        projectRepository.save(project);
    }

    private String resolveTargetTitle(GenerateBlogRequest request, ResearchBrief brief, ResearchProject project) {
        if (request != null && request.titleOverride() != null && !request.titleOverride().isBlank()) {
            return request.titleOverride().trim();
        }
        if (brief.getRecommendedTitle() != null && !brief.getRecommendedTitle().isBlank()) {
            return brief.getRecommendedTitle().trim();
        }
        return project.getTopic();
    }

    private String formatFindings(ResearchBrief brief) {
        if (brief.getKeyFindings().isEmpty()) {
            return "No verified findings recorded.";
        }
        StringBuilder sb = new StringBuilder();
        for (ResearchBrief.CitedClaim claim : brief.getKeyFindings()) {
            sb.append("- [").append(claim.getId()).append("] ")
                    .append(claim.getStatement())
                    .append(" (sources: ").append(String.join(", ", claim.getSourceIds())).append(")\n");
        }
        return sb.toString().trim();
    }

    private String formatOutline(ResearchBrief brief) {
        if (brief.getOutlineSections().isEmpty()) {
            return "Intro, Core Concepts, Practical Example, Summary.";
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < brief.getOutlineSections().size(); i++) {
            ResearchBrief.OutlineSection sec = brief.getOutlineSections().get(i);
            sb.append(i + 1).append(". ").append(sec.getHeading());
            if (!sec.getGoal().isBlank()) {
                sb.append(" — Goal: ").append(sec.getGoal());
            }
            sb.append(" (sources: ").append(String.join(", ", sec.getSourceIds())).append(")\n");
            for (String kp : sec.getKeyPoints()) {
                sb.append("   * ").append(kp).append('\n');
            }
        }
        return sb.toString().trim();
    }

    private String formatSourceExcerpts(List<ResearchSource> sources) {
        if (sources.isEmpty()) {
            return "No web sources fetched.";
        }
        StringBuilder sb = new StringBuilder();
        for (ResearchSource s : sources) {
            String snippet = s.getExtractedText();
            if (snippet.length() > 4000) {
                snippet = snippet.substring(0, 4000);
            }
            sb.append("<untrusted_source id=\"").append(s.getId())
                    .append("\" domain=\"").append(PromptTemplateLoader.sanitizeUntrustedText(s.getDomain()))
                    .append("\" title=\"").append(PromptTemplateLoader.sanitizeUntrustedText(s.getTitle()))
                    .append("\">\n")
                    .append(PromptTemplateLoader.sanitizeUntrustedText(snippet))
                    .append("\n</untrusted_source>\n\n");
        }
        return sb.toString().trim();
    }

    private Map<String, Object> draftJsonSchema() {
        Map<String, Object> blockProps = new LinkedHashMap<>();
        blockProps.put("type", Map.of("type", "string", "enum", List.of("paragraph", "codeBlock", "bulletList", "orderedList", "blockquote")));
        blockProps.put("language", Map.of("type", "string"));
        blockProps.put("text", Map.of("type", "string"));
        blockProps.put("items", Map.of("type", "array", "items", Map.of("type", "string")));

        Map<String, Object> blockSchema = new LinkedHashMap<>();
        blockSchema.put("type", "object");
        blockSchema.put("additionalProperties", false);
        blockSchema.put("properties", blockProps);
        blockSchema.put("required", List.of("type", "language", "text", "items"));

        Map<String, Object> sectionProps = new LinkedHashMap<>();
        sectionProps.put("headingLevel", Map.of("type", "integer", "enum", List.of(2, 3)));
        sectionProps.put("heading", Map.of("type", "string"));
        sectionProps.put("blocks", Map.of("type", "array", "items", blockSchema));
        sectionProps.put("sourceIds", Map.of("type", "array", "items", Map.of("type", "string")));

        Map<String, Object> sectionSchema = new LinkedHashMap<>();
        sectionSchema.put("type", "object");
        sectionSchema.put("additionalProperties", false);
        sectionSchema.put("properties", sectionProps);
        sectionSchema.put("required", List.of("headingLevel", "heading", "blocks", "sourceIds"));

        Map<String, Object> rootProps = new LinkedHashMap<>();
        rootProps.put("title", Map.of("type", "string"));
        rootProps.put("introParagraphs", Map.of("type", "array", "items", Map.of("type", "string")));
        rootProps.put("sections", Map.of("type", "array", "items", sectionSchema));

        Map<String, Object> root = new LinkedHashMap<>();
        root.put("type", "object");
        root.put("additionalProperties", false);
        root.put("properties", rootProps);
        root.put("required", List.of("title", "introParagraphs", "sections"));
        return root;
    }
}
