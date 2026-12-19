package com.quillora.repository;

import com.quillora.model.ResearchBrief;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Optional;

public interface ResearchBriefRepository extends MongoRepository<ResearchBrief, String> {

    Optional<ResearchBrief> findTopByProjectIdOrderByCreatedAtDesc(String projectId);

    void deleteByProjectId(String projectId);
}
