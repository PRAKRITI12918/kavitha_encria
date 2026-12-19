package com.quillora.controller;

import com.quillora.dto.ThoughtCategoryResponse;
import com.quillora.dto.ThoughtResponse;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.ResourceNotFoundException;
import com.quillora.service.ThoughtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ThoughtController.class)
class ThoughtControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ThoughtService thoughtService;

    @Test
    void returns201OnCreateAnd200OnListAndCategories() throws Exception {
        Instant now = Instant.parse("2026-12-06T10:00:00Z");
        ThoughtResponse response = new ThoughtResponse("t-1", "Idea", "Technology", now, now);
        when(thoughtService.create(any())).thenReturn(response);
        when(thoughtService.list(null)).thenReturn(List.of(response));
        when(thoughtService.listCategories()).thenReturn(List.of(new ThoughtCategoryResponse("Technology", 1)));

        mockMvc.perform(post("/api/thoughts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Idea\",\"category\":\"Technology\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value("t-1"))
                .andExpect(jsonPath("$.category").value("Technology"));

        mockMvc.perform(get("/api/thoughts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value("t-1"));

        mockMvc.perform(get("/api/thoughts/categories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].category").value("Technology"))
                .andExpect(jsonPath("$[0].count").value(1));
    }

    @Test
    void returns200OnUpdateAnd204EmptyBodyOnDelete() throws Exception {
        Instant created = Instant.parse("2026-12-06T10:00:00Z");
        Instant updated = Instant.parse("2026-12-06T10:05:00Z");
        when(thoughtService.update(eq("t-1"), any()))
                .thenReturn(new ThoughtResponse("t-1", "Edited", "Ideas", created, updated));

        mockMvc.perform(put("/api/thoughts/t-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Edited\",\"category\":\"Ideas\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("Edited"));

        mockMvc.perform(delete("/api/thoughts/t-1"))
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));
    }

    @Test
    void returns400OnValidationAndMalformedJsonAnd404OnMissingThought() throws Exception {
        mockMvc.perform(post("/api/thoughts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"   \",\"category\":\"General\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validation failed"))
                .andExpect(jsonPath("$.details.content").exists());

        mockMvc.perform(post("/api/thoughts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.details").isMap());

        when(thoughtService.list(any())).thenThrow(new BadRequestException("Category filter must be at most 60 characters"));
        mockMvc.perform(get("/api/thoughts").param("category", "a".repeat(61)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        doThrow(new ResourceNotFoundException("Thought not found: missing"))
                .when(thoughtService).delete("missing");
        mockMvc.perform(delete("/api/thoughts/missing"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message").value("Thought not found: missing"));
    }
}
