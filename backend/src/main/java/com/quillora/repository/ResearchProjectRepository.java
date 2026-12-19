package com.quillora.repository;

import com.quillora.model.ResearchProject;
import com.quillora.model.ResearchProjectStatus;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface ResearchProjectRepository extends MongoRepository<ResearchProject, String> {

    List<ResearchProject> findAllBy(Sort sort);

    List<ResearchProject> findByStatusIn(List<ResearchProjectStatus> statuses);
}
