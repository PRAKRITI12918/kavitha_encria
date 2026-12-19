package com.quillora.service;

import com.quillora.dto.WritingPreferencesResponse;
import com.quillora.dto.WritingPreferencesUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.model.WritingPreferences;
import com.quillora.model.WritingStyle;
import com.quillora.model.WritingTone;
import com.quillora.repository.WritingPreferencesRepository;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;

import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WritingPreferencesServiceTest {

    @Mock
    private WritingPreferencesRepository preferencesRepository;

    private WritingPreferencesService service;

    @BeforeEach
    void setUp() {
        service = new WritingPreferencesService(preferencesRepository);
    }

    @Test
    void returnsDefaultsWithoutSavingWhenNoDocumentExists() {
        when(preferencesRepository.findById(WritingPreferencesService.DEFAULT_ID))
                .thenReturn(Optional.empty());

        WritingPreferencesResponse response = service.getPreferences();

        assertEquals(WritingTone.NEUTRAL, response.defaultTone());
        assertEquals(WritingStyle.CLEAR_AND_CONCISE, response.writingStyle());
        assertEquals("", response.customInstructions());
        assertNull(response.updatedAt());
        assertEquals(WritingTone.values().length, response.toneOptions().size());
        assertEquals(WritingStyle.values().length, response.styleOptions().size());
        verify(preferencesRepository, never()).save(any());
    }

    @Test
    void mapsSavedDocumentAndPreservesUpdatedAt() {
        Instant savedAt = Instant.parse("2026-12-07T08:00:00Z");
        WritingPreferences stored = new WritingPreferences();
        stored.setId("default");
        stored.setDefaultTone(WritingTone.ANALYTICAL);
        stored.setWritingStyle(WritingStyle.TECHNICAL_GUIDE);
        stored.setCustomInstructions("Prefer short sections.");
        stored.setUpdatedAt(savedAt);

        when(preferencesRepository.findById(WritingPreferencesService.DEFAULT_ID))
                .thenReturn(Optional.of(stored));

        WritingPreferencesResponse response = service.getPreferences();

        assertEquals(WritingTone.ANALYTICAL, response.defaultTone());
        assertEquals(WritingStyle.TECHNICAL_GUIDE, response.writingStyle());
        assertEquals("Prefer short sections.", response.customInstructions());
        assertEquals(savedAt, response.updatedAt());
    }

    @Test
    void ignoresLegacyLanguageFieldInStoredMongoDocument() {
        Instant savedAt = Instant.parse("2026-12-07T08:05:00Z");
        Document legacyDocument = new Document("_id", "default")
                .append("defaultTone", "ANALYTICAL")
                .append("writingLanguage", "French")
                .append("writingStyle", "TECHNICAL_GUIDE")
                .append("customInstructions", "Prefer short sections.")
                .append("updatedAt", Date.from(savedAt));

        MongoCustomConversions conversions = new MongoCustomConversions(List.of());
        MongoMappingContext mappingContext = new MongoMappingContext();
        mappingContext.setSimpleTypeHolder(conversions.getSimpleTypeHolder());
        mappingContext.afterPropertiesSet();

        MappingMongoConverter converter =
                new MappingMongoConverter(NoOpDbRefResolver.INSTANCE, mappingContext);
        converter.setCustomConversions(conversions);
        converter.afterPropertiesSet();

        WritingPreferences mapped = converter.read(WritingPreferences.class, legacyDocument);
        when(preferencesRepository.findById(WritingPreferencesService.DEFAULT_ID))
                .thenReturn(Optional.of(mapped));

        WritingPreferencesResponse response = service.getPreferences();

        assertEquals(WritingTone.ANALYTICAL, response.defaultTone());
        assertEquals(WritingStyle.TECHNICAL_GUIDE, response.writingStyle());
        assertEquals("Prefer short sections.", response.customInstructions());
        assertEquals(savedAt, response.updatedAt());
    }

    @Test
    void updateStripsEndsPreservesInternalFormattingDefaultsNullInstructionsAndUsesDefaultId() {
        Instant savedAt = Instant.parse("2026-12-07T08:15:00Z");
        when(preferencesRepository.save(any(WritingPreferences.class))).thenAnswer(inv -> {
            WritingPreferences saved = inv.getArgument(0);
            saved.setUpdatedAt(savedAt);
            return saved;
        });

        WritingPreferencesUpdateRequest reqWithInternalSpacing = new WritingPreferencesUpdateRequest(
                WritingTone.CONVERSATIONAL,
                WritingStyle.EDITORIAL_ESSAY,
                "\n  Line one.\nLine  two.  \t"
        );
        WritingPreferencesResponse updated = service.updatePreferences(reqWithInternalSpacing);

        ArgumentCaptor<WritingPreferences> captor = ArgumentCaptor.forClass(WritingPreferences.class);
        verify(preferencesRepository).save(captor.capture());
        WritingPreferences persisted = captor.getValue();
        assertEquals("default", persisted.getId());
        assertEquals(WritingTone.CONVERSATIONAL, persisted.getDefaultTone());
        assertEquals(WritingStyle.EDITORIAL_ESSAY, persisted.getWritingStyle());
        assertEquals("Line one.\nLine  two.", persisted.getCustomInstructions());
        assertEquals(savedAt, updated.updatedAt());

        WritingPreferencesUpdateRequest reqWithNullInstructions = new WritingPreferencesUpdateRequest(
                WritingTone.NEUTRAL,
                WritingStyle.CLEAR_AND_CONCISE,
                null
        );
        WritingPreferencesResponse nullInstructionsResult = service.updatePreferences(reqWithNullInstructions);
        assertEquals("", nullInstructionsResult.customInstructions());
    }

    @Test
    void validatesInstructionsBoundariesAfterStrip() {
        when(preferencesRepository.save(any(WritingPreferences.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        String padded1000Instr = "\t " + "b".repeat(1000) + " \n";

        WritingPreferencesResponse exactBoundary = service.updatePreferences(
                new WritingPreferencesUpdateRequest(
                        WritingTone.PROFESSIONAL,
                        WritingStyle.PERSUASIVE,
                        padded1000Instr
                )
        );
        assertEquals(1000, exactBoundary.customInstructions().length());

        assertThrows(BadRequestException.class, () -> service.updatePreferences(
                new WritingPreferencesUpdateRequest(
                        WritingTone.NEUTRAL,
                        WritingStyle.CLEAR_AND_CONCISE,
                        "b".repeat(1001)
                )
        ));
    }
}
