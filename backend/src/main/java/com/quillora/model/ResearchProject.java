package com.quillora.model;

import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Document(collection = "research_projects")
public class ResearchProject {

    @Id
    private String id;

    private String topic;

    private String userBackground = "";

    private String roughNotes = "";

    private List<String> seedUrls = new ArrayList<>();

    private List<String> seedThoughtIds = new ArrayList<>();

    private List<String> preferredDomains = new ArrayList<>();

    private List<String> sourceIds = new ArrayList<>();

    private String latestBriefId;

    private List<String> generatedBlogIds = new ArrayList<>();

    private ResearchProjectStatus status = ResearchProjectStatus.CREATED;

    private String activeRunId;

    private String lastError;

    @CreatedDate
    private Instant createdAt;

    @LastModifiedDate
    @Indexed
    private Instant updatedAt;

    public ResearchProject() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public String getUserBackground() {
        return userBackground;
    }

    public void setUserBackground(String userBackground) {
        this.userBackground = userBackground != null ? userBackground : "";
    }

    public String getRoughNotes() {
        return roughNotes;
    }

    public void setRoughNotes(String roughNotes) {
        this.roughNotes = roughNotes != null ? roughNotes : "";
    }

    public List<String> getSeedUrls() {
        return seedUrls;
    }

    public void setSeedUrls(List<String> seedUrls) {
        this.seedUrls = seedUrls != null ? seedUrls : new ArrayList<>();
    }

    public List<String> getSeedThoughtIds() {
        return seedThoughtIds;
    }

    public void setSeedThoughtIds(List<String> seedThoughtIds) {
        this.seedThoughtIds = seedThoughtIds != null ? seedThoughtIds : new ArrayList<>();
    }

    public List<String> getPreferredDomains() {
        return preferredDomains;
    }

    public void setPreferredDomains(List<String> preferredDomains) {
        this.preferredDomains = preferredDomains != null ? preferredDomains : new ArrayList<>();
    }

    public List<String> getSourceIds() {
        return sourceIds;
    }

    public void setSourceIds(List<String> sourceIds) {
        this.sourceIds = sourceIds != null ? sourceIds : new ArrayList<>();
    }

    public String getLatestBriefId() {
        return latestBriefId;
    }

    public void setLatestBriefId(String latestBriefId) {
        this.latestBriefId = latestBriefId;
    }

    public List<String> getGeneratedBlogIds() {
        return generatedBlogIds;
    }

    public void setGeneratedBlogIds(List<String> generatedBlogIds) {
        this.generatedBlogIds = generatedBlogIds != null ? generatedBlogIds : new ArrayList<>();
    }

    public ResearchProjectStatus getStatus() {
        return status;
    }

    public void setStatus(ResearchProjectStatus status) {
        this.status = status != null ? status : ResearchProjectStatus.CREATED;
    }

    public String getActiveRunId() {
        return activeRunId;
    }

    public void setActiveRunId(String activeRunId) {
        this.activeRunId = activeRunId;
    }

    public String getLastError() {
        return lastError;
    }

    public void setLastError(String lastError) {
        this.lastError = lastError;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
