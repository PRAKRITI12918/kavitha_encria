package com.quillora.repository;

import com.quillora.model.ResearchSource;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface ResearchSourceRepository extends MongoRepository<ResearchSource, String> {

    List<ResearchSource> findByProjectIdOrderByTrustScoreDescFetchedAtAsc(String projectId);

    Optional<ResearchSource> findByProjectIdAndCanonicalUrl(String projectId, String canonicalUrl);

    Optional<ResearchSource> findByProjectIdAndContentHash(String projectId, String contentHash);

    void deleteByProjectId(String projectId);
}
