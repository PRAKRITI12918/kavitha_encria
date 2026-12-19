package com.quillora.service;

import com.quillora.dto.ThoughtCreateRequest;
import com.quillora.dto.ThoughtResponse;
import com.quillora.dto.ThoughtUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.ResourceNotFoundException;
import com.quillora.model.Thought;
import com.quillora.repository.ThoughtRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ThoughtServiceTest {

    @Mock
    private ThoughtRepository thoughtRepository;

    private ThoughtService thoughtService;

    @BeforeEach
    void setUp() {
        thoughtService = new ThoughtService(thoughtRepository, new CategoryNormalizer());
    }

    @Test
    void validatesAndTrimsContentBoundaries() {
        assertThrows(BadRequestException.class,
                () -> thoughtService.create(new ThoughtCreateRequest(" \u00A0 ", "General")));
        assertThrows(BadRequestException.class,
                () -> thoughtService.create(new ThoughtCreateRequest("a".repeat(10_001), "General")));

        when(thoughtRepository.findFirstByCategoryKeyOrderByCreatedAtAscIdAsc("general"))
                .thenReturn(Optional.empty());
        when(thoughtRepository.save(any(Thought.class))).thenAnswer(inv -> {
            Thought saved = inv.getArgument(0);
            saved.setId("t-max");
            return saved;
        });

        String maxContent = "a".repeat(10_000);
        ThoughtResponse created = thoughtService.create(
                new ThoughtCreateRequest("  " + maxContent + "  ", null)
        );
        assertEquals(10_000, created.content().length());
        assertEquals("General", created.category());
    }

    @Test
    void reusesOldestCategoryDisplaySpellingRegardlessOfCase() {
        Thought oldest = new Thought();
        oldest.setId("t-1");
        oldest.setCategory("Alpha");
        oldest.setCategoryKey("alpha");

        when(thoughtRepository.findFirstByCategoryKeyOrderByCreatedAtAscIdAsc("alpha"))
                .thenReturn(Optional.of(oldest));
        when(thoughtRepository.save(any(Thought.class))).thenAnswer(inv -> {
            Thought saved = inv.getArgument(0);
            saved.setId("t-2");
            return saved;
        });

        ThoughtResponse created = thoughtService.create(
                new ThoughtCreateRequest("Second idea", "  aLpHa  ")
        );
        assertEquals("Alpha", created.category());
    }

    @Test
    void updateExcludesEditedThoughtSoLoneCategoryCapitalizationCanChangeAndPreservesCreatedAt() {
        Instant originalCreated = Instant.parse("2026-01-01T10:00:00Z");
        Thought existing = new Thought();
        existing.setId("t-1");
        existing.setContent("Initial");
        existing.setCategory("alpha");
        existing.setCategoryKey("alpha");
        existing.setCreatedAt(originalCreated);

        when(thoughtRepository.findById("t-1")).thenReturn(Optional.of(existing));
        when(thoughtRepository.findFirstByCategoryKeyAndIdNotOrderByCreatedAtAscIdAsc("alpha", "t-1"))
                .thenReturn(Optional.empty());
        when(thoughtRepository.save(any(Thought.class))).thenAnswer(inv -> inv.getArgument(0));

        ThoughtResponse updated = thoughtService.update("t-1", new ThoughtUpdateRequest("Edited", "Alpha"));

        assertEquals("Alpha", updated.category());
        assertEquals("Edited", updated.content());
        assertEquals(originalCreated, updated.createdAt());
    }

    @Test
    void updateAndDeleteThrowNotFoundForUnknownId() {
        when(thoughtRepository.findById("missing")).thenReturn(Optional.empty());
        when(thoughtRepository.existsById("missing")).thenReturn(false);

        assertThrows(ResourceNotFoundException.class,
                () -> thoughtService.update("missing", new ThoughtUpdateRequest("Text", "General")));
        assertThrows(ResourceNotFoundException.class, () -> thoughtService.delete("missing"));
        verify(thoughtRepository, never()).deleteById(any());
    }
}
