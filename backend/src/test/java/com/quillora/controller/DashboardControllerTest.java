package com.quillora.controller;

import com.quillora.dto.BlogSummaryResponse;
import com.quillora.dto.DashboardSummaryResponse;
import com.quillora.dto.ThoughtResponse;
import com.quillora.exception.DatabaseUnavailableException;
import com.quillora.model.BlogStatus;
import com.quillora.service.DashboardService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(DashboardController.class)
class DashboardControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private DashboardService dashboardService;

    @Test
    void returns200AndExpectedSummaryBodyShape() throws Exception {
        Instant now = Instant.parse("2026-12-06T12:00:00Z");
        DashboardSummaryResponse summary = new DashboardSummaryResponse(
                4L,
                2L,
                5L,
                List.of(new BlogSummaryResponse("b-1", "Draft One", "Excerpt", BlogStatus.DRAFT, 50, now, now)),
                List.of(new ThoughtResponse("t-1", "Thought text", "General", now, now))
        );
        when(dashboardService.getSummary()).thenReturn(summary);

        mockMvc.perform(get("/api/dashboard/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalBlogs").value(4))
                .andExpect(jsonPath("$.draftBlogs").value(2))
                .andExpect(jsonPath("$.totalThoughts").value(5))
                .andExpect(jsonPath("$.recentBlogs[0].id").value("b-1"))
                .andExpect(jsonPath("$.recentThoughts[0].id").value("t-1"))
                .andExpect(jsonPath("$.recentThoughts[0].categoryKey").doesNotExist());
    }

    @Test
    void returnsStructuredErrorFormatOnFailure() throws Exception {
        when(dashboardService.getSummary())
                .thenThrow(new DatabaseUnavailableException("Mongo down", null));

        mockMvc.perform(get("/api/dashboard/summary"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.message").value("Database is currently unavailable"))
                .andExpect(jsonPath("$.details.database").value("DOWN"));
    }
}
