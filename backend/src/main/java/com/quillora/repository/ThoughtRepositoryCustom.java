package com.quillora.repository;

import com.quillora.dto.ThoughtCategoryResponse;

import java.util.List;

public interface ThoughtRepositoryCustom {

    List<ThoughtCategoryResponse> findCategoryCounts();
}
