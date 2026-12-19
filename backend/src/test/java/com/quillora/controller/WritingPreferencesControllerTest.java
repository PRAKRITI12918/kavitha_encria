package com.quillora.controller;

import com.quillora.dto.PreferenceOptionResponse;
import com.quillora.dto.WritingPreferencesResponse;
import com.quillora.dto.WritingPreferencesUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.model.WritingStyle;
import com.quillora.model.WritingTone;
import com.quillora.service.WritingPreferencesService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(WritingPreferencesController.class)
class WritingPreferencesControllerTest {

    private static final List<PreferenceOptionResponse> TONES = List.of(
            new PreferenceOptionResponse("NEUTRAL", "Neutral"),
            new PreferenceOptionResponse("CONVERSATIONAL", "Conversational")
    );

    private static final List<PreferenceOptionResponse> STYLES = List.of(
            new PreferenceOptionResponse("CLEAR_AND_CONCISE", "Clear and concise"),
            new PreferenceOptionResponse("EDITORIAL_ESSAY", "Editorial essay")
    );

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private WritingPreferencesService preferencesService;

    @Test
    void returnsPreferencesWithoutExposingId() throws Exception {
        WritingPreferencesResponse defaults = new WritingPreferencesResponse(
                WritingTone.NEUTRAL,
                WritingStyle.CLEAR_AND_CONCISE,
                "",
                null,
                TONES,
                STYLES
        );
        when(preferencesService.getPreferences()).thenReturn(defaults);

        mockMvc.perform(get("/api/preferences"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.defaultTone").value("NEUTRAL"))
                .andExpect(jsonPath("$.writingStyle").value("CLEAR_AND_CONCISE"))
                .andExpect(jsonPath("$.customInstructions").value(""))
                .andExpect(jsonPath("$.updatedAt").doesNotExist())
                .andExpect(jsonPath("$.toneOptions[0].value").value("NEUTRAL"))
                .andExpect(jsonPath("$.toneOptions[0].label").value("Neutral"))
                .andExpect(jsonPath("$.styleOptions[0].value").value("CLEAR_AND_CONCISE"))
                .andExpect(jsonPath("$.writingLanguage").doesNotExist())
                .andExpect(jsonPath("$.id").doesNotExist());
    }

    @Test
    void updateIgnoresUnknownFieldsAndReturns200WithoutId() throws Exception {
        Instant updatedAt = Instant.parse("2026-12-07T08:30:00Z");
        when(preferencesService.updatePreferences(any())).thenReturn(new WritingPreferencesResponse(
                WritingTone.CONVERSATIONAL,
                WritingStyle.EDITORIAL_ESSAY,
                "Keep examples concrete.",
                updatedAt,
                TONES,
                STYLES
        ));

        String body = """
                {
                  "id": "client-forged-id",
                  "updatedAt": "1999-01-01T00:00:00Z",
                  "extraField": "ignored",
                  "writingLanguage": "German",
                  "defaultTone": "CONVERSATIONAL",
                  "writingStyle": "EDITORIAL_ESSAY",
                  "customInstructions": "Keep examples concrete."
                }
                """;

        mockMvc.perform(put("/api/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.defaultTone").value("CONVERSATIONAL"))
                .andExpect(jsonPath("$.writingStyle").value("EDITORIAL_ESSAY"))
                .andExpect(jsonPath("$.customInstructions").value("Keep examples concrete."))
                .andExpect(jsonPath("$.updatedAt").value("2026-12-07T08:30:00Z"))
                .andExpect(jsonPath("$.id").doesNotExist())
                .andExpect(jsonPath("$.writingLanguage").doesNotExist())
                .andExpect(jsonPath("$.extraField").doesNotExist());

        ArgumentCaptor<WritingPreferencesUpdateRequest> captor =
                ArgumentCaptor.forClass(WritingPreferencesUpdateRequest.class);
        verify(preferencesService).updatePreferences(captor.capture());
        assertEquals(WritingTone.CONVERSATIONAL, captor.getValue().defaultTone());
        assertEquals(WritingStyle.EDITORIAL_ESSAY, captor.getValue().writingStyle());
        assertEquals("Keep examples concrete.", captor.getValue().customInstructions());
    }

    @Test
    void returns400ForValidationEnumMalformedJsonAndBadRequestAnd500OnUnexpectedError() throws Exception {
        mockMvc.perform(put("/api/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "writingStyle": "CLEAR_AND_CONCISE"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Validation failed"))
                .andExpect(jsonPath("$.details.defaultTone").exists());

        mockMvc.perform(put("/api/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "defaultTone": "INVALID_TONE",
                                  "writingStyle": "CLEAR_AND_CONCISE"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.details").isMap());

        mockMvc.perform(put("/api/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"defaultTone\":"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.details").isMap());

        when(preferencesService.updatePreferences(any()))
                .thenThrow(new BadRequestException("Custom instructions must be at most 1000 characters"));
        mockMvc.perform(put("/api/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "defaultTone": "NEUTRAL",
                                  "writingStyle": "CLEAR_AND_CONCISE",
                                  "customInstructions": "x"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Custom instructions must be at most 1000 characters"))
                .andExpect(jsonPath("$.details").isMap());

        when(preferencesService.getPreferences()).thenThrow(new RuntimeException("boom"));
        mockMvc.perform(get("/api/preferences"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500))
                .andExpect(jsonPath("$.message").value("An unexpected error occurred"))
                .andExpect(jsonPath("$.details").isMap());
    }
}
