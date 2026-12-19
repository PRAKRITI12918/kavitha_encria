package com.quillora.service;

import com.quillora.ai.provider.AiProvider;
import com.quillora.config.ResearchSafetyProperties;
import com.quillora.dto.GenerationRunResponse;
import com.quillora.dto.ResearchProjectCreateRequest;
import com.quillora.dto.ResearchProjectDetailResponse;
import com.quillora.dto.ResearchProjectSummaryResponse;
import com.quillora.dto.SourceResponse;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.ConflictException;
import com.quillora.exception.ResourceNotFoundException;
import com.quillora.model.GenerationRun;
import com.quillora.model.GenerationStage;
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
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class ResearchOrchestratorService {

    public static final class CancellationHandle {
        private final AtomicBoolean cancelled = new AtomicBoolean(false);

        public void cancel() {
            cancelled.set(true);
        }

        public boolean isCancelled() {
            return cancelled.get();
        }
    }

    private final ResearchProjectRepository projectRepository;
    private final ResearchSourceRepository sourceRepository;
    private final ResearchBriefRepository briefRepository;
    private final GenerationRunRepository runRepository;
    private final ThoughtRepository thoughtRepository;
    private final SourceService sourceService;
    private final ResearchBriefService briefService;
    private final SearchProvider searchProvider;
    private final AiProvider aiProvider;
    private final SpendGuardService spendGuardService;
    private final SafeWebFetcher webFetcher;
    private final ResearchSafetyProperties safetyProperties;
    private final TaskExecutor taskExecutor;

    private final Map<String, CancellationHandle> activeHandles = new ConcurrentHashMap<>();

    public ResearchOrchestratorService(
            ResearchProjectRepository projectRepository,
            ResearchSourceRepository sourceRepository,
            ResearchBriefRepository briefRepository,
            GenerationRunRepository runRepository,
            ThoughtRepository thoughtRepository,
            SourceService sourceService,
            ResearchBriefService briefService,
            SearchProvider searchProvider,
            AiProvider aiProvider,
            SpendGuardService spendGuardService,
            SafeWebFetcher webFetcher,
            ResearchSafetyProperties safetyProperties,
            @Qualifier("researchTaskExecutor") TaskExecutor taskExecutor
    ) {
        this.projectRepository = projectRepository;
        this.sourceRepository = sourceRepository;
        this.briefRepository = briefRepository;
        this.runRepository = runRepository;
        this.thoughtRepository = thoughtRepository;
        this.sourceService = sourceService;
        this.briefService = briefService;
        this.searchProvider = searchProvider;
        this.aiProvider = aiProvider;
        this.spendGuardService = spendGuardService;
        this.webFetcher = webFetcher;
        this.safetyProperties = safetyProperties;
        this.taskExecutor = taskExecutor;
    }

    public ResearchProjectDetailResponse createProject(ResearchProjectCreateRequest request) {
        String topic = request.topic() != null ? request.topic().trim() : "";
        if (topic.isEmpty()) {
            throw new BadRequestException("Topic is required");
        }

        ResearchProject project = new ResearchProject();
        project.setTopic(topic);
        project.setUserBackground(request.userBackground() != null ? request.userBackground().trim() : "");
        project.setRoughNotes(request.roughNotes() != null ? request.roughNotes().trim() : "");
        project.setSeedUrls(normalizeSeedUrls(request.seedUrls()));
        project.setSeedThoughtIds(normalizeThoughtIds(request.seedThoughtIds()));
        project.setPreferredDomains(normalizeDomains(request.preferredDomains()));
        project.setStatus(ResearchProjectStatus.CREATED);

        ResearchProject saved = projectRepository.save(project);
        return buildDetailResponse(saved);
    }

    public List<ResearchProjectSummaryResponse> listProjects() {
        List<ResearchProject> projects = projectRepository.findAllBy(
                Sort.by(Sort.Direction.DESC, "updatedAt").and(Sort.by(Sort.Direction.DESC, "id"))
        );
        return projects.stream()
                .map(p -> new ResearchProjectSummaryResponse(
                        p.getId(),
                        p.getTopic(),
                        p.getStatus(),
                        p.getSourceIds().size(),
                        p.getLatestBriefId() != null && !p.getLatestBriefId().isBlank(),
                        p.getGeneratedBlogIds().size(),
                        p.getActiveRunId(),
                        p.getLastError(),
                        p.getCreatedAt(),
                        p.getUpdatedAt()
                ))
                .toList();
    }

    public ResearchProjectDetailResponse getProjectDetail(String projectId) {
        ResearchProject project = findProjectOrThrow(projectId);
        return buildDetailResponse(project);
    }

    public void deleteProject(String projectId) {
        ResearchProject project = findProjectOrThrow(projectId);
        if (project.getActiveRunId() != null) {
            CancellationHandle handle = activeHandles.get(project.getActiveRunId());
            if (handle != null) {
                handle.cancel();
            }
        }
        sourceRepository.deleteByProjectId(projectId);
        briefRepository.deleteByProjectId(projectId);
        projectRepository.deleteById(projectId);
    }

    public SourceResponse addManualSource(String projectId, String rawUrl) {
        ResearchProject project = findProjectOrThrow(projectId);
        ResearchSource saved = sourceService.fetchAndSaveSingleSource(project, rawUrl, true);
        if (saved.getId() != null && !project.getSourceIds().contains(saved.getId())) {
            project.getSourceIds().add(saved.getId());
            projectRepository.save(project);
        }
        return toSourceResponse(saved);
    }

    public GenerationRunResponse startDiscovery(String projectId) {
        ResearchProject project = findProjectOrThrow(projectId);
        ensureNoActiveRun(project);

        if (!aiProvider.isConfigured()) {
            throw new BadRequestException("OpenAI API key is not configured. Set OPENAI_API_KEY before running research analysis.");
        }
        if (!searchProvider.isConfigured()
                && project.getSeedUrls().isEmpty()
                && project.getSourceIds().isEmpty()
                && project.getRoughNotes().isBlank()
                && project.getSeedThoughtIds().isEmpty()) {
            throw new BadRequestException(
                    "Tavily Search is not configured and no seed URLs or notes were provided. Add links/notes or configure TAVILY_API_KEY."
            );
        }
        spendGuardService.checkDailyBudget();

        GenerationRun run = createQueuedRun(project, GenerationStage.SEARCH_AND_FETCH, aiProvider.defaultModel());
        project.setStatus(ResearchProjectStatus.RESEARCHING);
        project.setActiveRunId(run.getId());
        project.setLastError(null);
        projectRepository.save(project);

        CancellationHandle handle = new CancellationHandle();
        activeHandles.put(run.getId(), handle);
        taskExecutor.execute(() -> executeDiscoveryJob(projectId, run.getId(), handle));
        return toRunResponse(run);
    }

    public GenerationRunResponse getRun(String runId) {
        GenerationRun run = runRepository.findById(runId)
                .orElseThrow(() -> new ResourceNotFoundException("Generation run not found: " + runId));
        return toRunResponse(run);
    }

    public GenerationRunResponse cancelRun(String runId) {
        GenerationRun run = runRepository.findById(runId)
                .orElseThrow(() -> new ResourceNotFoundException("Generation run not found: " + runId));
        CancellationHandle handle = activeHandles.get(runId);
        if (handle != null) {
            handle.cancel();
        }
        if (run.getStatus() == GenerationStatus.QUEUED || run.getStatus() == GenerationStatus.RUNNING) {
            run.setStatus(GenerationStatus.CANCELLED);
            run.setProgressStep("Cancelled by author");
            run.setFinishedAt(Instant.now());
            runRepository.save(run);

            projectRepository.findById(run.getProjectId()).ifPresent(project -> {
                if (runId.equals(project.getActiveRunId())) {
                    project.setActiveRunId(null);
                    project.setStatus(project.getLatestBriefId() != null
                            ? ResearchProjectStatus.BRIEF_READY
                            : ResearchProjectStatus.CANCELLED);
                    projectRepository.save(project);
                }
            });
        }
        return toRunResponse(run);
    }

    public ResearchProject findProjectOrThrow(String projectId) {
        return projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Research project not found: " + projectId));
    }

    public void ensureNoActiveRun(ResearchProject project) {
        if (project.getActiveRunId() != null && !project.getActiveRunId().isBlank()) {
            boolean active = runRepository.findById(project.getActiveRunId())
                    .map(r -> r.getStatus() == GenerationStatus.QUEUED || r.getStatus() == GenerationStatus.RUNNING)
                    .orElse(false);
            if (active) {
                throw new ConflictException("A research or generation job is already running for this project.");
            }
        }
    }

    public GenerationRun createQueuedRun(ResearchProject project, GenerationStage stage, String model) {
        GenerationRun run = new GenerationRun();
        run.setProjectId(project.getId());
        run.setStage(stage);
        run.setStatus(GenerationStatus.QUEUED);
        run.setProgressStep("Queued");
        run.setProgressPercent(5);
        run.setProvider(aiProvider.id().slug());
        run.setModel(model);
        return runRepository.save(run);
    }

    public CancellationHandle registerHandle(String runId) {
        CancellationHandle handle = new CancellationHandle();
        activeHandles.put(runId, handle);
        return handle;
    }

    public void releaseHandle(String runId) {
        activeHandles.remove(runId);
    }

    public GenerationRunResponse toRunResponse(GenerationRun run) {
        return new GenerationRunResponse(
                run.getId(),
                run.getProjectId(),
                run.getStage(),
                run.getStatus(),
                run.getProgressStep(),
                run.getProgressPercent(),
                run.getProvider(),
                run.getModel(),
                run.getInputTokens(),
                run.getOutputTokens(),
                run.getEstimatedCostUsd(),
                run.getErrorMessage(),
                run.getResultBriefId(),
                run.getResultBlogId(),
                run.getStartedAt(),
                run.getFinishedAt(),
                run.getCreatedAt()
        );
    }

    void executeDiscoveryJob(String projectId, String runId, CancellationHandle handle) {
        try {
            ResearchProject project = projectRepository.findById(projectId).orElse(null);
            GenerationRun run = runRepository.findById(runId).orElse(null);
            if (project == null || run == null) {
                return;
            }

            run.setStatus(GenerationStatus.RUNNING);
            run.setStartedAt(Instant.now());
            run.setProgressStep("Searching technical sources");
            run.setProgressPercent(15);
            runRepository.save(run);

            if (handle.isCancelled()) {
                markRunCancelled(project, run);
                return;
            }

            List<SearchResult> searchResults = discoverSearchResults(project, handle);
            if (handle.isCancelled()) {
                markRunCancelled(project, run);
                return;
            }

            run.setProgressStep("Fetching and extracting reference pages");
            run.setProgressPercent(45);
            runRepository.save(run);

            sourceService.collectSourcesForProject(project, searchResults, handle::isCancelled);
            List<ResearchSource> allSources = sourceService.getProjectSources(projectId);
            project.setSourceIds(allSources.stream().map(ResearchSource::getId).toList());
            projectRepository.save(project);

            if (handle.isCancelled()) {
                markRunCancelled(project, run);
                return;
            }

            run.setStage(GenerationStage.ANALYZE_BRIEF);
            run.setProgressStep("Analyzing sources and building cited research brief");
            run.setProgressPercent(75);
            runRepository.save(run);

            spendGuardService.checkDailyBudget();
            ResearchBriefService.BriefAnalysisOutcome outcome =
                    briefService.analyzeAndCreateBrief(project, allSources, runId);

            spendGuardService.checkRunBudget(outcome.usage().estimatedCostUsd());

            ResearchBrief brief = outcome.brief();
            project.setLatestBriefId(brief.getId());
            project.setStatus(ResearchProjectStatus.BRIEF_READY);
            project.setActiveRunId(null);
            project.setLastError(null);
            projectRepository.save(project);

            run.setStatus(GenerationStatus.COMPLETED);
            run.setProgressStep("Research brief ready");
            run.setProgressPercent(100);
            run.setInputTokens(outcome.usage().inputTokens());
            run.setOutputTokens(outcome.usage().outputTokens());
            run.setEstimatedCostUsd(outcome.usage().estimatedCostUsd());
            run.setResultBriefId(brief.getId());
            run.setFinishedAt(Instant.now());
            runRepository.save(run);
        } catch (Exception ex) {
            GenerationRun run = runRepository.findById(runId).orElse(null);
            ResearchProject project = projectRepository.findById(projectId).orElse(null);
            if (handle.isCancelled()) {
                if (project != null && run != null) {
                    markRunCancelled(project, run);
                }
            } else {
                if (run != null) {
                    run.setStatus(GenerationStatus.FAILED);
                    run.setErrorMessage(ex.getMessage() != null ? ex.getMessage() : "Research discovery failed");
                    run.setFinishedAt(Instant.now());
                    runRepository.save(run);
                }
                if (project != null) {
                    project.setStatus(project.getLatestBriefId() != null
                            ? ResearchProjectStatus.BRIEF_READY
                            : ResearchProjectStatus.FAILED);
                    project.setActiveRunId(null);
                    project.setLastError(ex.getMessage());
                    projectRepository.save(project);
                }
            }
        } finally {
            activeHandles.remove(runId);
        }
    }

    private List<SearchResult> discoverSearchResults(ResearchProject project, CancellationHandle handle) {
        if (!searchProvider.isConfigured()) {
            return List.of();
        }
        List<String> queries = buildSearchQueries(project);
        List<SearchResult> results = new ArrayList<>();
        int perQuery = Math.max(1, safetyProperties.getMaxSourcesPerRun());
        for (String query : queries) {
            if (handle.isCancelled()) {
                break;
            }
            try {
                results.addAll(searchProvider.search(query, perQuery));
            } catch (Exception ignored) {
                // Allow seed links or partial query results to continue safely.
            }
        }
        return results;
    }

    private List<String> buildSearchQueries(ResearchProject project) {
        int maxQueries = safetyProperties.getMaxSearchQueries();
        List<String> queries = new ArrayList<>();
        queries.add(project.getTopic() + " official documentation guide");
        if (maxQueries >= 2) {
            queries.add(project.getTopic() + " best practices architecture examples");
        }
        return queries.subList(0, Math.min(queries.size(), maxQueries));
    }

    private void markRunCancelled(ResearchProject project, GenerationRun run) {
        run.setStatus(GenerationStatus.CANCELLED);
        run.setProgressStep("Cancelled");
        run.setFinishedAt(Instant.now());
        runRepository.save(run);

        project.setActiveRunId(null);
        project.setStatus(project.getLatestBriefId() != null
                ? ResearchProjectStatus.BRIEF_READY
                : ResearchProjectStatus.CANCELLED);
        projectRepository.save(project);
    }

    private List<String> normalizeSeedUrls(List<String> rawUrls) {
        if (rawUrls == null || rawUrls.isEmpty()) {
            return List.of();
        }
        Set<String> normalized = new LinkedHashSet<>();
        for (String raw : rawUrls) {
            if (raw != null && !raw.isBlank()) {
                normalized.add(webFetcher.canonicalizeAndValidateUrl(raw));
            }
        }
        if (normalized.size() > 10) {
            throw new BadRequestException("At most 10 seed URLs are allowed");
        }
        return new ArrayList<>(normalized);
    }

    private List<String> normalizeThoughtIds(List<String> rawIds) {
        if (rawIds == null || rawIds.isEmpty()) {
            return List.of();
        }
        Set<String> cleaned = new LinkedHashSet<>();
        for (String raw : rawIds) {
            if (raw != null && !raw.isBlank()) {
                String id = raw.trim();
                if (!thoughtRepository.existsById(id)) {
                    throw new BadRequestException("Thought not found: " + id);
                }
                cleaned.add(id);
            }
        }
        return new ArrayList<>(cleaned);
    }

    private List<String> normalizeDomains(List<String> rawDomains) {
        if (rawDomains == null || rawDomains.isEmpty()) {
            return List.of();
        }
        Set<String> cleaned = new LinkedHashSet<>();
        for (String domain : rawDomains) {
            if (domain != null && !domain.isBlank()) {
                cleaned.add(domain.trim().toLowerCase());
            }
        }
        return new ArrayList<>(cleaned);
    }

    private ResearchProjectDetailResponse buildDetailResponse(ResearchProject project) {
        List<SourceResponse> sources = sourceService.getProjectSources(project.getId()).stream()
                .map(this::toSourceResponse)
                .toList();
        ResearchBrief latestBrief = project.getLatestBriefId() != null
                ? briefRepository.findById(project.getLatestBriefId()).orElse(null)
                : briefRepository.findTopByProjectIdOrderByCreatedAtDesc(project.getId()).orElse(null);
        List<GenerationRunResponse> runs = runRepository.findByProjectIdOrderByCreatedAtDesc(project.getId()).stream()
                .map(this::toRunResponse)
                .toList();

        return new ResearchProjectDetailResponse(
                project.getId(),
                project.getTopic(),
                project.getUserBackground(),
                project.getRoughNotes(),
                project.getSeedUrls(),
                project.getSeedThoughtIds(),
                project.getPreferredDomains(),
                project.getGeneratedBlogIds(),
                project.getStatus(),
                project.getActiveRunId(),
                project.getLastError(),
                sources,
                briefService.toResponse(latestBrief),
                runs,
                project.getCreatedAt(),
                project.getUpdatedAt()
        );
    }

    private SourceResponse toSourceResponse(ResearchSource s) {
        return new SourceResponse(
                s.getId(),
                s.getProjectId(),
                s.getCanonicalUrl(),
                s.getDomain(),
                s.getTitle(),
                s.getAuthor(),
                s.getPublishedDate(),
                s.getSourceType(),
                s.getTrustScore(),
                s.getExcerpt(),
                s.getWordCount(),
                s.getFetchStatus(),
                s.getFetchError(),
                s.getFetchedAt()
        );
    }
}
