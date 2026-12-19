package com.quillora.service;

import com.quillora.dto.PreferenceOptionResponse;
import com.quillora.dto.WritingPreferencesResponse;
import com.quillora.dto.WritingPreferencesUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.model.WritingPreferences;
import com.quillora.model.WritingStyle;
import com.quillora.model.WritingTone;
import com.quillora.repository.WritingPreferencesRepository;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.List;

@Service
public class WritingPreferencesService {

    public static final String DEFAULT_ID = "default";
    public static final WritingTone DEFAULT_TONE = WritingTone.NEUTRAL;
    public static final WritingStyle DEFAULT_STYLE = WritingStyle.CLEAR_AND_CONCISE;
    public static final String DEFAULT_CUSTOM_INSTRUCTIONS = "";
    public static final int MAX_INSTRUCTIONS_LENGTH = 1000;

    private static final List<PreferenceOptionResponse> TONE_OPTIONS = Arrays.stream(WritingTone.values())
            .map(tone -> new PreferenceOptionResponse(tone.name(), tone.getLabel()))
            .toList();

    private static final List<PreferenceOptionResponse> STYLE_OPTIONS = Arrays.stream(WritingStyle.values())
            .map(style -> new PreferenceOptionResponse(style.name(), style.getLabel()))
            .toList();

    private final WritingPreferencesRepository preferencesRepository;

    public WritingPreferencesService(WritingPreferencesRepository preferencesRepository) {
        this.preferencesRepository = preferencesRepository;
    }

    public WritingPreferencesResponse getPreferences() {
        return preferencesRepository.findById(DEFAULT_ID)
                .map(this::toResponse)
                .orElseGet(this::defaultResponse);
    }

    public WritingPreferencesResponse updatePreferences(WritingPreferencesUpdateRequest request) {
        String normalizedInstructions = normalizeCustomInstructions(request.customInstructions());

        WritingPreferences entity = new WritingPreferences();
        entity.setId(DEFAULT_ID);
        entity.setDefaultTone(request.defaultTone());
        entity.setWritingStyle(request.writingStyle());
        entity.setCustomInstructions(normalizedInstructions);

        WritingPreferences saved = preferencesRepository.save(entity);
        return toResponse(saved);
    }

    private String normalizeCustomInstructions(String rawInstructions) {
        if (rawInstructions == null) {
            return DEFAULT_CUSTOM_INSTRUCTIONS;
        }
        String stripped = rawInstructions.strip();
        if (stripped.length() > MAX_INSTRUCTIONS_LENGTH) {
            throw new BadRequestException("Custom instructions must be at most " + MAX_INSTRUCTIONS_LENGTH + " characters");
        }
        return stripped;
    }

    private WritingPreferencesResponse defaultResponse() {
        return new WritingPreferencesResponse(
                DEFAULT_TONE,
                DEFAULT_STYLE,
                DEFAULT_CUSTOM_INSTRUCTIONS,
                null,
                TONE_OPTIONS,
                STYLE_OPTIONS
        );
    }

    private WritingPreferencesResponse toResponse(WritingPreferences entity) {
        WritingTone tone = entity.getDefaultTone() != null ? entity.getDefaultTone() : DEFAULT_TONE;
        WritingStyle style = entity.getWritingStyle() != null ? entity.getWritingStyle() : DEFAULT_STYLE;
        String instructions = entity.getCustomInstructions() != null ? entity.getCustomInstructions() : DEFAULT_CUSTOM_INSTRUCTIONS;

        return new WritingPreferencesResponse(
                tone,
                style,
                instructions,
                entity.getUpdatedAt(),
                TONE_OPTIONS,
                STYLE_OPTIONS
        );
    }
}
