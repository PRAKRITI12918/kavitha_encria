package com.quillora.service;

import com.quillora.dto.WritingPreferencesResponse;
import com.quillora.dto.WritingProfileResponse;
import com.quillora.dto.WritingProfileUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.model.Blog;
import com.quillora.model.WritingProfile;
import com.quillora.model.WritingStyle;
import com.quillora.model.WritingTone;
import com.quillora.repository.BlogRepository;
import com.quillora.repository.WritingProfileRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WritingProfileServiceTest {

    @Mock
    private WritingProfileRepository profileRepository;

    @Mock
    private BlogRepository blogRepository;

    @Mock
    private WritingPreferencesService preferencesService;

    private WritingProfileService service;

    @BeforeEach
    void setUp() {
        service = new WritingProfileService(profileRepository, blogRepository, preferencesService);
    }

    @Test
    void validatesSampleBlogsAndBuildsNonCopyingDirectiveBlock() {
        when(blogRepository.existsById("blog-1")).thenReturn(true);
        when(profileRepository.save(any(WritingProfile.class))).thenAnswer(inv -> inv.getArgument(0));

        WritingProfileResponse saved = service.updateProfile(new WritingProfileUpdateRequest(
                List.of("blog-1", "blog-1"),
                List.of("  Direct, crisp openings.  "),
                "  Explain concepts step by step.  "
        ));

        assertEquals(List.of("blog-1"), saved.sampleBlogIds());
        assertEquals(List.of("Direct, crisp openings."), saved.customSampleExcerpts());
        assertEquals("Explain concepts step by step.", saved.derivedVoiceSummary());

        Blog blog = new Blog();
        blog.setId("blog-1");
        blog.setPlainText("Start with why a pattern matters before listing methods.");

        WritingProfile stored = new WritingProfile();
        stored.setId("default");
        stored.setSampleBlogIds(saved.sampleBlogIds());
        stored.setCustomSampleExcerpts(saved.customSampleExcerpts());
        stored.setDerivedVoiceSummary(saved.derivedVoiceSummary());

        when(profileRepository.findById("default")).thenReturn(Optional.of(stored));
        when(blogRepository.findById("blog-1")).thenReturn(Optional.of(blog));
        when(preferencesService.getPreferences()).thenReturn(new WritingPreferencesResponse(
                WritingTone.CONVERSATIONAL,
                WritingStyle.TECHNICAL_GUIDE,
                "Avoid buzzwords.",
                null,
                List.of(),
                List.of()
        ));

        String directives = service.buildStyleDirectiveBlock();
        assertTrue(directives.contains("Tone: Conversational"));
        assertTrue(directives.contains("Style: Technical guide"));
        assertTrue(directives.contains("Author instructions: Avoid buzzwords."));
        assertTrue(directives.contains("NEVER copy sentences"));
        assertTrue(directives.contains("Start with why a pattern matters"));
    }

    @Test
    void rejectsTooManySamplesOrMissingBlogId() {
        when(blogRepository.existsById("missing-blog")).thenReturn(false);
        assertThrows(BadRequestException.class, () -> service.updateProfile(
                new WritingProfileUpdateRequest(List.of("missing-blog"), List.of(), "")
        ));

        assertThrows(BadRequestException.class, () -> service.updateProfile(
                new WritingProfileUpdateRequest(List.of("a", "b", "c", "d"), List.of(), "")
        ));
    }
}
