package com.quillora.model;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Document(collection = "writing_profiles")
public class WritingProfile {

    @Id
    private String id;

    private List<String> sampleBlogIds = new ArrayList<>();

    private List<String> customSampleExcerpts = new ArrayList<>();

    private String derivedVoiceSummary = "";

    @LastModifiedDate
    private Instant updatedAt;

    public WritingProfile() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public List<String> getSampleBlogIds() {
        return sampleBlogIds;
    }

    public void setSampleBlogIds(List<String> sampleBlogIds) {
        this.sampleBlogIds = sampleBlogIds != null ? sampleBlogIds : new ArrayList<>();
    }

    public List<String> getCustomSampleExcerpts() {
        return customSampleExcerpts;
    }

    public void setCustomSampleExcerpts(List<String> customSampleExcerpts) {
        this.customSampleExcerpts = customSampleExcerpts != null ? customSampleExcerpts : new ArrayList<>();
    }

    public String getDerivedVoiceSummary() {
        return derivedVoiceSummary;
    }

    public void setDerivedVoiceSummary(String derivedVoiceSummary) {
        this.derivedVoiceSummary = derivedVoiceSummary != null ? derivedVoiceSummary : "";
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
