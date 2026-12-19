package com.quillora.service;

import com.quillora.dto.BlogSummaryResponse;
import com.quillora.dto.DashboardSummaryResponse;
import com.quillora.model.BlogStatus;
import com.quillora.model.Thought;
import com.quillora.repository.BlogRepository;
import com.quillora.repository.ThoughtRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DashboardServiceTest {

    @Mock
    private BlogRepository blogRepository;

    @Mock
    private ThoughtRepository thoughtRepository;

    private DashboardService dashboardService;

    @BeforeEach
    void setUp() {
        dashboardService = new DashboardService(blogRepository, thoughtRepository);
    }

    @Test
    void returnsCountsAndRequestsLimit5WithExpectedSorting() {
        Instant now = Instant.parse("2026-12-06T12:00:00Z");
        BlogSummaryResponse blog = new BlogSummaryResponse(
                "b-1", "Recent Essay", "Excerpt", BlogStatus.DRAFT, 120, now, now
        );
        Thought thought = new Thought();
        thought.setId("t-1");
        thought.setContent("Captured idea");
        thought.setCategory("Ideas");
        thought.setCategoryKey("ideas");
        thought.setCreatedAt(now);
        thought.setUpdatedAt(now);

        when(blogRepository.count()).thenReturn(7L);
        when(blogRepository.countByStatus(BlogStatus.DRAFT)).thenReturn(3L);
        when(thoughtRepository.count()).thenReturn(9L);
        when(blogRepository.findRecentSummaries(any(Pageable.class))).thenReturn(List.of(blog));
        when(thoughtRepository.findAll(any(Pageable.class))).thenReturn(new PageImpl<>(List.of(thought)));

        DashboardSummaryResponse summary = dashboardService.getSummary();

        assertEquals(7L, summary.totalBlogs());
        assertEquals(3L, summary.draftBlogs());
        assertEquals(9L, summary.totalThoughts());
        assertEquals(1, summary.recentBlogs().size());
        assertEquals("b-1", summary.recentBlogs().getFirst().id());
        assertEquals(1, summary.recentThoughts().size());
        assertEquals("t-1", summary.recentThoughts().getFirst().id());
        assertEquals("Ideas", summary.recentThoughts().getFirst().category());

        ArgumentCaptor<Pageable> blogPageCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(blogRepository).findRecentSummaries(blogPageCaptor.capture());
        Pageable blogPage = blogPageCaptor.getValue();
        assertEquals(0, blogPage.getPageNumber());
        assertEquals(5, blogPage.getPageSize());
        assertEquals(Sort.Direction.DESC, blogPage.getSort().getOrderFor("updatedAt").getDirection());
        assertEquals(Sort.Direction.DESC, blogPage.getSort().getOrderFor("id").getDirection());

        ArgumentCaptor<Pageable> thoughtPageCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(thoughtRepository).findAll(thoughtPageCaptor.capture());
        Pageable thoughtPage = thoughtPageCaptor.getValue();
        assertEquals(0, thoughtPage.getPageNumber());
        assertEquals(5, thoughtPage.getPageSize());
        assertEquals(Sort.Direction.DESC, thoughtPage.getSort().getOrderFor("createdAt").getDirection());
        assertEquals(Sort.Direction.DESC, thoughtPage.getSort().getOrderFor("id").getDirection());
    }

    @Test
    void returnsZerosAndEmptyListsWhenDatabaseIsEmpty() {
        when(blogRepository.count()).thenReturn(0L);
        when(blogRepository.countByStatus(BlogStatus.DRAFT)).thenReturn(0L);
        when(thoughtRepository.count()).thenReturn(0L);
        when(blogRepository.findRecentSummaries(any(Pageable.class))).thenReturn(List.of());
        when(thoughtRepository.findAll(any(Pageable.class))).thenReturn(new PageImpl<>(List.of()));

        DashboardSummaryResponse summary = dashboardService.getSummary();

        assertEquals(0L, summary.totalBlogs());
        assertEquals(0L, summary.draftBlogs());
        assertEquals(0L, summary.totalThoughts());
        assertTrue(summary.recentBlogs().isEmpty());
        assertTrue(summary.recentThoughts().isEmpty());
    }
}
