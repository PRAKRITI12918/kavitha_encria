package com.quillora.repository;

import com.quillora.model.Thought;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface ThoughtRepository extends MongoRepository<Thought, String>, ThoughtRepositoryCustom {

    List<Thought> findAllByOrderByCreatedAtDescIdDesc();

    List<Thought> findByCategoryKeyOrderByCreatedAtDescIdDesc(String categoryKey);

    Optional<Thought> findFirstByCategoryKeyOrderByCreatedAtAscIdAsc(String categoryKey);

    Optional<Thought> findFirstByCategoryKeyAndIdNotOrderByCreatedAtAscIdAsc(String categoryKey, String id);
}
