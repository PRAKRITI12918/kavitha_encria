package com.quillora.repository;

import com.quillora.model.WritingPreferences;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface WritingPreferencesRepository extends MongoRepository<WritingPreferences, String> {
}
