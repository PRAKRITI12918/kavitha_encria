package com.quillora.repository;

import com.quillora.dto.BlogSummaryResponse;
import com.quillora.model.Blog;
import com.quillora.model.BlogStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.util.List;

public interface BlogRepository extends MongoRepository<Blog, String> {

    @Query(value = "{}", fields = "{ 'title': 1, 'excerpt': 1, 'status': 1, 'wordCount': 1, 'createdAt': 1, 'updatedAt': 1 }")
    List<BlogSummaryResponse> findAllSummaries(Sort sort);

    @Query(value = "{ 'status': ?0 }", fields = "{ 'title': 1, 'excerpt': 1, 'status': 1, 'wordCount': 1, 'createdAt': 1, 'updatedAt': 1 }")
    List<BlogSummaryResponse> findSummariesByStatus(BlogStatus status, Sort sort);

    @Query(value = "{}", fields = "{ 'title': 1, 'excerpt': 1, 'status': 1, 'wordCount': 1, 'createdAt': 1, 'updatedAt': 1 }")
    List<BlogSummaryResponse> findRecentSummaries(Pageable pageable);

    long countByStatus(BlogStatus status);
}
