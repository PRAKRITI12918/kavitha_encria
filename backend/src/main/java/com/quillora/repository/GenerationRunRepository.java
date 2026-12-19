package com.quillora.repository;

import com.quillora.model.GenerationRun;
import com.quillora.model.GenerationStatus;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.Instant;
import java.util.List;

public interface GenerationRunRepository extends MongoRepository<GenerationRun, String> {

    List<GenerationRun> findByCreatedAtBetween(Instant startInclusive, Instant endExclusive);

    List<GenerationRun> findByStatusIn(List<GenerationStatus> statuses);

    List<GenerationRun> findByProjectIdOrderByCreatedAtDesc(String projectId);
}
