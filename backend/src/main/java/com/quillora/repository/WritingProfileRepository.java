package com.quillora.repository;

import com.quillora.model.WritingProfile;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface WritingProfileRepository extends MongoRepository<WritingProfile, String> {
}
