package com.quillora.model;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "writing_preferences")
public class WritingPreferences {

    @Id
    private String id;

    private WritingTone defaultTone;

    private WritingStyle writingStyle;

    private String customInstructions;

    @LastModifiedDate
    private Instant updatedAt;

    public WritingPreferences() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public WritingTone getDefaultTone() {
        return defaultTone;
    }

    public void setDefaultTone(WritingTone defaultTone) {
        this.defaultTone = defaultTone;
    }

    public WritingStyle getWritingStyle() {
        return writingStyle;
    }

    public void setWritingStyle(WritingStyle writingStyle) {
        this.writingStyle = writingStyle;
    }

    public String getCustomInstructions() {
        return customInstructions;
    }

    public void setCustomInstructions(String customInstructions) {
        this.customInstructions = customInstructions;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
