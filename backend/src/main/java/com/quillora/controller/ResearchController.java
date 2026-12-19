package com.quillora.controller;

import com.quillora.dto.AddSourceRequest;
import com.quillora.dto.GenerateBlogRequest;
import com.quillora.dto.GenerationRunResponse;
import com.quillora.dto.ResearchBriefResponse;
import com.quillora.dto.ResearchBriefUpdateRequest;
import com.quillora.dto.ResearchProjectCreateRequest;
import com.quillora.dto.ResearchProjectDetailResponse;
import com.quillora.dto.ResearchProjectSummaryResponse;
import com.quillora.dto.SourceResponse;
import com.quillora.service.BlogGenerationService;
import com.quillora.service.ResearchBriefService;
import com.quillora.service.ResearchOrchestratorService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/research")
public class ResearchController {

    private final ResearchOrchestratorService orchestratorService;
    private final ResearchBriefService briefService;
    private final BlogGenerationService blogGenerationService;

    public ResearchController(
            ResearchOrchestratorService orchestratorService,
            ResearchBriefService briefService,
            BlogGenerationService blogGenerationService
    ) {
        this.orchestratorService = orchestratorService;
        this.briefService = briefService;
        this.blogGenerationService = blogGenerationService;
    }

    @PostMapping("/projects")
    @ResponseStatus(HttpStatus.CREATED)
    public ResearchProjectDetailResponse createProject(@Valid @RequestBody ResearchProjectCreateRequest request) {
        return orchestratorService.createProject(request);
    }

    @GetMapping("/projects")
    public List<ResearchProjectSummaryResponse> listProjects() {
        return orchestratorService.listProjects();
    }

    @GetMapping("/projects/{id}")
    public ResearchProjectDetailResponse getProject(@PathVariable String id) {
        return orchestratorService.getProjectDetail(id);
    }

    @DeleteMapping("/projects/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteProject(@PathVariable String id) {
        orchestratorService.deleteProject(id);
    }

    @PostMapping("/projects/{id}/discover")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public GenerationRunResponse startDiscovery(@PathVariable String id) {
        return orchestratorService.startDiscovery(id);
    }

    @PostMapping("/projects/{id}/sources")
    @ResponseStatus(HttpStatus.CREATED)
    public SourceResponse addSource(
            @PathVariable String id,
            @Valid @RequestBody AddSourceRequest request
    ) {
        return orchestratorService.addManualSource(id, request.url());
    }

    @PutMapping("/projects/{id}/brief")
    public ResearchBriefResponse updateBrief(
            @PathVariable String id,
            @Valid @RequestBody ResearchBriefUpdateRequest request
    ) {
        return briefService.updateBrief(id, request);
    }

    @PostMapping("/projects/{id}/generate-blog")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public GenerationRunResponse generateBlog(
            @PathVariable String id,
            @Valid @RequestBody(required = false) GenerateBlogRequest request
    ) {
        return blogGenerationService.startBlogGeneration(id, request);
    }

    @GetMapping("/runs/{runId}")
    public GenerationRunResponse getRun(@PathVariable String runId) {
        return orchestratorService.getRun(runId);
    }

    @PostMapping("/runs/{runId}/cancel")
    public GenerationRunResponse cancelRun(@PathVariable String runId) {
        return orchestratorService.cancelRun(runId);
    }
}
