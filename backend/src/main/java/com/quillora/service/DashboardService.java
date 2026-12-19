package com.quillora.service;

import com.quillora.dto.BlogSummaryResponse;
import com.quillora.dto.DashboardSummaryResponse;
import com.quillora.dto.ThoughtResponse;
import com.quillora.model.BlogStatus;
import com.quillora.model.Thought;
import com.quillora.repository.BlogRepository;
import com.quillora.repository.ThoughtRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class DashboardService {

    private static final int RECENT_LIMIT = 5;

    private final BlogRepository blogRepository;
    private final ThoughtRepository thoughtRepository;

    public DashboardService(BlogRepository blogRepository, ThoughtRepository thoughtRepository) {
        this.blogRepository = blogRepository;
        this.thoughtRepository = thoughtRepository;
    }

    public DashboardSummaryResponse getSummary() {
        long totalBlogs = blogRepository.count();
        long draftBlogs = blogRepository.countByStatus(BlogStatus.DRAFT);
        long totalThoughts = thoughtRepository.count();

        Pageable recentBlogsPage = PageRequest.of(
                0,
                RECENT_LIMIT,
                Sort.by(Sort.Direction.DESC, "updatedAt").and(Sort.by(Sort.Direction.DESC, "id"))
        );
        List<BlogSummaryResponse> recentBlogs = blogRepository.findRecentSummaries(recentBlogsPage);

        Pageable recentThoughtsPage = PageRequest.of(
                0,
                RECENT_LIMIT,
                Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by(Sort.Direction.DESC, "id"))
        );
        List<ThoughtResponse> recentThoughts = thoughtRepository.findAll(recentThoughtsPage)
                .getContent()
                .stream()
                .map(this::toThoughtResponse)
                .toList();

        return new DashboardSummaryResponse(
                totalBlogs,
                draftBlogs,
                totalThoughts,
                recentBlogs,
                recentThoughts
        );
    }

    private ThoughtResponse toThoughtResponse(Thought thought) {
        return new ThoughtResponse(
                thought.getId(),
                thought.getContent(),
                thought.getCategory(),
                thought.getCreatedAt(),
                thought.getUpdatedAt()
        );
    }
}
