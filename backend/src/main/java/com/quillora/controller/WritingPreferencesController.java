package com.quillora.controller;

import com.quillora.dto.WritingPreferencesResponse;
import com.quillora.dto.WritingPreferencesUpdateRequest;
import com.quillora.service.WritingPreferencesService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/preferences")
public class WritingPreferencesController {

    private final WritingPreferencesService preferencesService;

    public WritingPreferencesController(WritingPreferencesService preferencesService) {
        this.preferencesService = preferencesService;
    }

    @GetMapping
    public WritingPreferencesResponse getPreferences() {
        return preferencesService.getPreferences();
    }

    @PutMapping
    public WritingPreferencesResponse updatePreferences(
            @Valid @RequestBody WritingPreferencesUpdateRequest request
    ) {
        return preferencesService.updatePreferences(request);
    }
}
