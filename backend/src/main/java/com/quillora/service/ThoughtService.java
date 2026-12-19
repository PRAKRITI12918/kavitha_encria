package com.quillora.service;

import com.quillora.dto.ThoughtCategoryResponse;
import com.quillora.dto.ThoughtCreateRequest;
import com.quillora.dto.ThoughtResponse;
import com.quillora.dto.ThoughtUpdateRequest;
import com.quillora.exception.ResourceNotFoundException;
import com.quillora.model.Thought;
import com.quillora.repository.ThoughtRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class ThoughtService {

    private final ThoughtRepository thoughtRepository;
    private final CategoryNormalizer categoryNormalizer;

    public ThoughtService(ThoughtRepository thoughtRepository, CategoryNormalizer categoryNormalizer) {
        this.thoughtRepository = thoughtRepository;
        this.categoryNormalizer = categoryNormalizer;
    }

    public List<ThoughtResponse> list(String rawCategory) {
        String filterKey = categoryNormalizer.normalizeFilterKeyOrNull(rawCategory);
        List<Thought> results = filterKey == null
                ? thoughtRepository.findAllByOrderByCreatedAtDescIdDesc()
                : thoughtRepository.findByCategoryKeyOrderByCreatedAtDescIdDesc(filterKey);
        return results.stream().map(this::toResponse).toList();
    }

    public List<ThoughtCategoryResponse> listCategories() {
        return thoughtRepository.findCategoryCounts();
    }

    public ThoughtResponse create(ThoughtCreateRequest request) {
        String content = categoryNormalizer.normalizeContent(request.content());
        String submittedDisplay = categoryNormalizer.normalizeDisplay(request.category());
        String key = categoryNormalizer.toKey(submittedDisplay);

        String displayCategory = thoughtRepository
                .findFirstByCategoryKeyOrderByCreatedAtAscIdAsc(key)
                .map(thought -> thought.getCategory())
                .orElse(submittedDisplay);

        Thought thought = new Thought();
        thought.setContent(content);
        thought.setCategory(displayCategory);
        thought.setCategoryKey(key);

        return toResponse(thoughtRepository.save(thought));
    }

    public ThoughtResponse update(String id, ThoughtUpdateRequest request) {
        Thought existing = thoughtRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Thought not found: " + id));

        String content = categoryNormalizer.normalizeContent(request.content());
        String submittedDisplay = categoryNormalizer.normalizeDisplay(request.category());
        String key = categoryNormalizer.toKey(submittedDisplay);

        String displayCategory = thoughtRepository
                .findFirstByCategoryKeyAndIdNotOrderByCreatedAtAscIdAsc(key, id)
                .map(thought -> thought.getCategory())
                .orElse(submittedDisplay);

        existing.setContent(content);
        existing.setCategory(displayCategory);
        existing.setCategoryKey(key);

        return toResponse(thoughtRepository.save(existing));
    }

    public void delete(String id) {
        if (!thoughtRepository.existsById(id)) {
            throw new ResourceNotFoundException("Thought not found: " + id);
        }
        thoughtRepository.deleteById(id);
    }

    private ThoughtResponse toResponse(Thought thought) {
        return new ThoughtResponse(
                thought.getId(),
                thought.getContent(),
                thought.getCategory(),
                thought.getCreatedAt(),
                thought.getUpdatedAt()
        );
    }
}
