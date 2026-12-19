package com.quillora.service;

import com.quillora.dto.HealthResponse;
import com.quillora.exception.DatabaseUnavailableException;
import org.bson.Document;
import org.springframework.data.mongodb.MongoDatabaseFactory;
import org.springframework.stereotype.Service;

@Service
public class HealthService {

    private final MongoDatabaseFactory mongoDatabaseFactory;

    public HealthService(MongoDatabaseFactory mongoDatabaseFactory) {
        this.mongoDatabaseFactory = mongoDatabaseFactory;
    }

    public HealthResponse checkHealth() {
        try {
            var db = mongoDatabaseFactory.getMongoDatabase();
            Document pingResult = db.runCommand(new Document("ping", 1));
            Number ok = pingResult.get("ok", Number.class);
            if (ok == null || ok.doubleValue() != 1.0) {
                throw new DatabaseUnavailableException("MongoDB ping returned non-ok status", null);
            }
            return new HealthResponse("UP", "UP", db.getName());
        } catch (DatabaseUnavailableException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new DatabaseUnavailableException("Failed to ping MongoDB", ex);
        }
    }
}
