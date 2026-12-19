package com.quillora.controller;

import com.quillora.dto.GenerationRunResponse;
import com.quillora.dto.ResearchProjectDetailResponse;
import com.quillora.model.GenerationStage;
import com.quillora.model.GenerationStatus;
import com.quillora.model.ResearchProjectStatus;
import com.quillora.service.BlogGenerationService;
import com.quillora.service.ResearchBriefService;
import com.quillora.service.ResearchOrchestratorService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ResearchController.class)
class ResearchControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ResearchOrchestratorService orchestratorService;

    @MockitoBean
    private ResearchBriefService briefService;

    @MockitoBean
    private BlogGenerationService blogGenerationService;

    @Test
    void createsProjectStartsDiscoveryAndPollsOrCancelsRun() throws Exception {
        ResearchProjectDetailResponse detail = new ResearchProjectDetailResponse(
                "proj-1",
                "Java Collections",
                "",
                "",
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                ResearchProjectStatus.CREATED,
                null,
                null,
                List.of(),
                null,
                List.of(),
                Instant.now(),
                Instant.now()
        );
        when(orchestratorService.createProject(any())).thenReturn(detail);

        GenerationRunResponse queued = new GenerationRunResponse(
                "run-1", "proj-1", GenerationStage.SEARCH_AND_FETCH, GenerationStatus.QUEUED,
                "Queued", 5, "openai", "gpt-4.1-mini", 0, 0, 0.0, null, null, null,
                null, null, Instant.now()
        );
        when(orchestratorService.startDiscovery("proj-1")).thenReturn(queued);
        when(orchestratorService.getRun("run-1")).thenReturn(queued);
        when(orchestratorService.cancelRun("run-1")).thenReturn(new GenerationRunResponse(
                "run-1", "proj-1", GenerationStage.SEARCH_AND_FETCH, GenerationStatus.CANCELLED,
                "Cancelled", 5, "openai", "gpt-4.1-mini", 0, 0, 0.0, null, null, null,
                null, Instant.now(), Instant.now()
        ));
        when(blogGenerationService.startBlogGeneration(any(), any())).thenReturn(new GenerationRunResponse(
                "run-2", "proj-1", GenerationStage.GENERATE_BLOG, GenerationStatus.QUEUED,
                "Queued", 5, "openai", "gpt-4.1-mini", 0, 0, 0.0, null, "brief-1", null,
                null, null, Instant.now()
        ));

        mockMvc.perform(post("/api/research/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "topic": "Java Collections" }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("proj-1"))
                .andExpect(jsonPath("$.topic").value("Java Collections"));

        mockMvc.perform(post("/api/research/projects/proj-1/discover"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.id").value("run-1"))
                .andExpect(jsonPath("$.status").value("QUEUED"));

        mockMvc.perform(get("/api/research/runs/run-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("QUEUED"));

        mockMvc.perform(post("/api/research/runs/run-1/cancel"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        mockMvc.perform(post("/api/research/projects/proj-1/generate-blog")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"titleOverride\":\"Custom Title\"}"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.id").value("run-2"))
                .andExpect(jsonPath("$.stage").value("GENERATE_BLOG"));

        mockMvc.perform(post("/api/research/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "topic": "   " }
                                """))
                .andExpect(status().isBadRequest());
    }
}
