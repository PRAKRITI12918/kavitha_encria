package com.quillora.repository;

import com.quillora.dto.ThoughtCategoryResponse;
import com.quillora.model.Thought;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.Aggregation;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class ThoughtRepositoryImpl implements ThoughtRepositoryCustom {

    private final MongoTemplate mongoTemplate;

    public ThoughtRepositoryImpl(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    @Override
    public List<ThoughtCategoryResponse> findCategoryCounts() {
        Aggregation aggregation = Aggregation.newAggregation(
                Aggregation.sort(Sort.by(Sort.Direction.ASC, "createdAt").and(Sort.by(Sort.Direction.ASC, "_id"))),
                Aggregation.group("categoryKey")
                        .first("category").as("category")
                        .count().as("count"),
                Aggregation.project("category", "count").andExclude("_id"),
                Aggregation.sort(Sort.by(Sort.Direction.DESC, "count").and(Sort.by(Sort.Direction.ASC, "category")))
        );
        return mongoTemplate.aggregate(aggregation, Thought.class, ThoughtCategoryResponse.class)
                .getMappedResults();
    }
}
