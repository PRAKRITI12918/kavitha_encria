package com.quillora.model;

import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "generation_runs")
@CompoundIndex(name = "project_created_idx", def = "{ 'projectId': 1, 'createdAt': -1 }")
@CompoundIndex(name = "status_created_idx", def = "{ 'status': 1, 'createdAt': -1 }")
public class GenerationRun {

    @Id
    private String id;

    @Indexed
    private String projectId;

    private GenerationStage stage;

    private GenerationStatus status = GenerationStatus.QUEUED;

    private String progressStep = "";

    private int progressPercent;

    private String provider;

    private String model;

    private int inputTokens;

    private int outputTokens;

    private double estimatedCostUsd;

    private String errorMessage;

    private String resultBriefId;

    private String resultBlogId;

    private Instant startedAt;

    private Instant finishedAt;

    @CreatedDate
    private Instant createdAt;

    public GenerationRun() {
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getProjectId() {
        return projectId;
    }

    public void setProjectId(String projectId) {
        this.projectId = projectId;
    }

    public GenerationStage getStage() {
        return stage;
    }

    public void setStage(GenerationStage stage) {
        this.stage = stage;
    }

    public GenerationStatus getStatus() {
        return status;
    }

    public void setStatus(GenerationStatus status) {
        this.status = status;
    }

    public String getProgressStep() {
        return progressStep;
    }

    public void setProgressStep(String progressStep) {
        this.progressStep = progressStep != null ? progressStep : "";
    }

    public int getProgressPercent() {
        return progressPercent;
    }

    public void setProgressPercent(int progressPercent) {
        this.progressPercent = Math.max(0, Math.min(100, progressPercent));
    }

    public String getProvider() {
        return provider;
    }

    public void setProvider(String provider) {
        this.provider = provider;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public int getInputTokens() {
        return inputTokens;
    }

    public void setInputTokens(int inputTokens) {
        this.inputTokens = Math.max(0, inputTokens);
    }

    public int getOutputTokens() {
        return outputTokens;
    }

    public void setOutputTokens(int outputTokens) {
        this.outputTokens = Math.max(0, outputTokens);
    }

    public double getEstimatedCostUsd() {
        return estimatedCostUsd;
    }

    public void setEstimatedCostUsd(double estimatedCostUsd) {
        this.estimatedCostUsd = Math.max(0.0, estimatedCostUsd);
    }

    public String getErrorMessage() {
        return errorMessage;
    }

    public void setErrorMessage(String errorMessage) {
        this.errorMessage = errorMessage;
    }

    public String getResultBriefId() {
        return resultBriefId;
    }

    public void setResultBriefId(String resultBriefId) {
        this.resultBriefId = resultBriefId;
    }

    public String getResultBlogId() {
        return resultBlogId;
    }

    public void setResultBlogId(String resultBlogId) {
        this.resultBlogId = resultBlogId;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public void setStartedAt(Instant startedAt) {
        this.startedAt = startedAt;
    }

    public Instant getFinishedAt() {
        return finishedAt;
    }

    public void setFinishedAt(Instant finishedAt) {
        this.finishedAt = finishedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
