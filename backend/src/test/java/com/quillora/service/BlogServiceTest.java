package com.quillora.service;

import com.quillora.dto.BlogCreateRequest;
import com.quillora.dto.BlogResponse;
import com.quillora.dto.BlogUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.ConflictException;
import com.quillora.model.Blog;
import com.quillora.model.BlogStatus;
import com.quillora.repository.BlogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.OptimisticLockingFailureException;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BlogServiceTest {

    @Mock
    private BlogRepository blogRepository;

    private BlogService blogService;

    @BeforeEach
    void setUp() {
        blogService = new BlogService(blogRepository, new TiptapContentProcessor());
    }

    @Test
    void rejectsCreateWhenBothTitleAndContentAreBlank() {
        Map<String, Object> emptyDoc = Map.of(
                "type", "doc",
                "content", List.of(Map.of("type", "paragraph"))
        );

        assertThrows(
                BadRequestException.class,
                () -> blogService.create(new BlogCreateRequest("   ", emptyDoc, BlogStatus.DRAFT))
        );
        verify(blogRepository, never()).save(any());
    }

    @Test
    void defaultsBlankTitleWithContentToUntitled() {
        Map<String, Object> doc = Map.of(
                "type", "doc",
                "content", List.of(
                        Map.of("type", "paragraph",
                                "content", List.of(Map.of("type", "text", "text", "Some draft words")))
                )
        );
        when(blogRepository.save(any(Blog.class))).thenAnswer(inv -> {
            Blog saved = inv.getArgument(0);
            saved.setId("blog-1");
            saved.setVersion(0L);
            return saved;
        });

        BlogResponse response = blogService.create(new BlogCreateRequest("   ", doc, null));
        assertEquals("Untitled", response.title());
        assertEquals(BlogStatus.DRAFT, response.status());
        assertEquals(3, response.wordCount());
    }

    @Test
    void rejectsUpdateWhenExpectedVersionIsStale() {
        Blog existing = new Blog();
        existing.setId("blog-1");
        existing.setVersion(3L);

        when(blogRepository.findById("blog-1")).thenReturn(Optional.of(existing));

        Map<String, Object> doc = Map.of("type", "doc", "content", List.of());
        BlogUpdateRequest staleRequest = new BlogUpdateRequest(2L, "Title", doc, BlogStatus.DRAFT);

        assertThrows(ConflictException.class, () -> blogService.update("blog-1", staleRequest));
        verify(blogRepository, never()).save(any());
    }

    @Test
    void mapsOptimisticLockingFailureExceptionToConflictException() {
        Instant originalCreated = Instant.parse("2026-01-01T00:00:00Z");
        Blog existing = new Blog();
        existing.setId("blog-1");
        existing.setVersion(1L);
        existing.setCreatedAt(originalCreated);
        existing.setSourceIds(List.of("src-1"));
        existing.setThoughtIds(List.of("t-1"));

        when(blogRepository.findById("blog-1")).thenReturn(Optional.of(existing));
        when(blogRepository.save(any(Blog.class)))
                .thenThrow(new OptimisticLockingFailureException("concurrent modification"));

        Map<String, Object> doc = Map.of(
                "type", "doc",
                "content", List.of(
                        Map.of("type", "paragraph",
                                "content", List.of(Map.of("type", "text", "text", "Updated")))
                )
        );
        BlogUpdateRequest request = new BlogUpdateRequest(1L, "Updated", doc, BlogStatus.PUBLISHED);

        assertThrows(ConflictException.class, () -> blogService.update("blog-1", request));
        assertEquals(originalCreated, existing.getCreatedAt());
        assertEquals(List.of("src-1"), existing.getSourceIds());
        assertEquals(List.of("t-1"), existing.getThoughtIds());
    }

    @Test
    void createsResearchDraftWithLinkedSourceAndThoughtIds() {
        Map<String, Object> doc = Map.of(
                "type", "doc",
                "content", List.of(
                        Map.of("type", "paragraph",
                                "content", List.of(Map.of("type", "text", "text", "Research backed intro.")))
                )
        );
        when(blogRepository.save(any(Blog.class))).thenAnswer(inv -> {
            Blog saved = inv.getArgument(0);
            saved.setId("blog-res-1");
            return saved;
        });

        BlogResponse response = blogService.createDraftFromResearch(
                "Java Collections Draft",
                doc,
                List.of("src-1", "src-2"),
                List.of("th-1")
        );

        assertEquals("blog-res-1", response.id());
        assertEquals(BlogStatus.DRAFT, response.status());
        assertEquals(List.of("src-1", "src-2"), response.sourceIds());
        assertEquals(List.of("th-1"), response.thoughtIds());
    }
}
