package com.quillora.service;

import com.quillora.dto.BlogCreateRequest;
import com.quillora.dto.BlogResponse;
import com.quillora.dto.BlogSummaryResponse;
import com.quillora.dto.BlogUpdateRequest;
import com.quillora.exception.BadRequestException;
import com.quillora.exception.ConflictException;
import com.quillora.exception.ResourceNotFoundException;
import com.quillora.model.Blog;
import com.quillora.model.BlogStatus;
import com.quillora.repository.BlogRepository;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Service
public class BlogService {

    private static final int MAX_TITLE_LENGTH = 200;

    private final BlogRepository blogRepository;
    private final TiptapContentProcessor contentProcessor;

    public BlogService(BlogRepository blogRepository, TiptapContentProcessor contentProcessor) {
        this.blogRepository = blogRepository;
        this.contentProcessor = contentProcessor;
    }

    public BlogResponse create(BlogCreateRequest request) {
        contentProcessor.validateContentJson(request.contentJson());
        String plainText = contentProcessor.extractPlainText(request.contentJson());
        String normalizedTitle = normalizeTitle(request.title());

        if (normalizedTitle.isEmpty() && plainText.isBlank()) {
            throw new BadRequestException("Title and content cannot both be empty");
        }
        String finalTitle = normalizedTitle.isEmpty() ? "Untitled" : normalizedTitle;

        Blog blog = new Blog();
        blog.setTitle(finalTitle);
        blog.setContentJson(request.contentJson());
        blog.setPlainText(plainText);
        blog.setExcerpt(contentProcessor.createExcerpt(plainText));
        blog.setWordCount(contentProcessor.countWords(plainText));
        blog.setStatus(request.status() != null ? request.status() : BlogStatus.DRAFT);
        blog.setSourceIds(new ArrayList<>());
        blog.setThoughtIds(new ArrayList<>());

        return toResponse(blogRepository.save(blog));
    }

    public BlogResponse createDraftFromResearch(
            String rawTitle,
            Map<String, Object> contentJson,
            List<String> sourceIds,
            List<String> thoughtIds
    ) {
        contentProcessor.validateContentJson(contentJson);
        String plainText = contentProcessor.extractPlainText(contentJson);
        String normalizedTitle = normalizeTitle(rawTitle);
        if (normalizedTitle.isEmpty() && plainText.isBlank()) {
            throw new BadRequestException("Generated draft cannot be empty");
        }
        String finalTitle = normalizedTitle.isEmpty() ? "Untitled Draft" : normalizedTitle;

        Blog blog = new Blog();
        blog.setTitle(finalTitle);
        blog.setContentJson(contentJson);
        blog.setPlainText(plainText);
        blog.setExcerpt(contentProcessor.createExcerpt(plainText));
        blog.setWordCount(contentProcessor.countWords(plainText));
        blog.setStatus(BlogStatus.DRAFT);
        blog.setSourceIds(sourceIds != null ? new ArrayList<>(sourceIds) : new ArrayList<>());
        blog.setThoughtIds(thoughtIds != null ? new ArrayList<>(thoughtIds) : new ArrayList<>());

        return toResponse(blogRepository.save(blog));
    }

    public BlogResponse getById(String id) {
        Blog blog = blogRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Blog not found: " + id));
        return toResponse(blog);
    }

    public BlogResponse update(String id, BlogUpdateRequest request) {
        Blog existing = blogRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Blog not found: " + id));

        if (!Objects.equals(existing.getVersion(), request.expectedVersion())) {
            Map<String, Object> details = existing.getVersion() != null
                    ? Map.of("currentVersion", existing.getVersion())
                    : Map.of();
            throw new ConflictException("Blog has been modified elsewhere", details);
        }

        contentProcessor.validateContentJson(request.contentJson());
        String plainText = contentProcessor.extractPlainText(request.contentJson());
        String normalizedTitle = normalizeTitle(request.title());
        String finalTitle = normalizedTitle.isEmpty() ? "Untitled" : normalizedTitle;

        existing.setTitle(finalTitle);
        existing.setContentJson(request.contentJson());
        existing.setPlainText(plainText);
        existing.setExcerpt(contentProcessor.createExcerpt(plainText));
        existing.setWordCount(contentProcessor.countWords(plainText));
        if (request.status() != null) {
            existing.setStatus(request.status());
        }

        try {
            return toResponse(blogRepository.save(existing));
        } catch (OptimisticLockingFailureException ex) {
            throw new ConflictException("Blog update conflicted with a newer save", Map.of());
        }
    }

    public List<BlogSummaryResponse> listSummaries(BlogStatus status) {
        Sort sort = Sort.by(Sort.Direction.DESC, "updatedAt");
        if (status != null) {
            return blogRepository.findSummariesByStatus(status, sort);
        }
        return blogRepository.findAllSummaries(sort);
    }

    public void delete(String id) {
        if (!blogRepository.existsById(id)) {
            throw new ResourceNotFoundException("Blog not found: " + id);
        }
        blogRepository.deleteById(id);
    }

    private String normalizeTitle(String rawTitle) {
        String trimmed = rawTitle == null ? "" : rawTitle.trim();
        if (trimmed.length() > MAX_TITLE_LENGTH) {
            throw new BadRequestException("Title must be at most " + MAX_TITLE_LENGTH + " characters");
        }
        return trimmed;
    }

    private BlogResponse toResponse(Blog blog) {
        return new BlogResponse(
                blog.getId(),
                blog.getTitle(),
                blog.getContentJson(),
                blog.getPlainText(),
                blog.getExcerpt(),
                blog.getWordCount(),
                blog.getStatus(),
                blog.getSourceIds(),
                blog.getThoughtIds(),
                blog.getVersion(),
                blog.getCreatedAt(),
                blog.getUpdatedAt()
        );
    }
}
