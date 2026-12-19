package com.quillora.controller;

import com.quillora.dto.WritingProfileResponse;
import com.quillora.service.WritingProfileService;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(WritingProfileController.class)
class WritingProfileControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private WritingProfileService profileService;

    @Test
    void getsAndUpdatesWritingProfile() throws Exception {
        when(profileService.getProfile()).thenReturn(
                new WritingProfileResponse(List.of(), List.of(), "", null)
        );
        when(profileService.updateProfile(any())).thenReturn(
                new WritingProfileResponse(
                        List.of("blog-1"),
                        List.of("Clear step-by-step code examples."),
                        "Practical teaching voice.",
                        Instant.parse("2026-12-17T10:00:00Z")
                )
        );

        mockMvc.perform(get("/api/writing-profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sampleBlogIds").isArray());

        mockMvc.perform(put("/api/writing-profile")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "sampleBlogIds": ["blog-1"],
                                  "customSampleExcerpts": ["Clear step-by-step code examples."],
                                  "derivedVoiceSummary": "Practical teaching voice."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sampleBlogIds[0]").value("blog-1"))
                .andExpect(jsonPath("$.derivedVoiceSummary").value("Practical teaching voice."));
    }
}
