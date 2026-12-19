package com.quillora.model;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "sources")
@CompoundIndex(name = "project_canonical_url_idx", def = "{ 'projectId': 1, 'canonicalUrl': 1 }", unique = true)
@CompoundIndex(name = "project_content_hash_idx", def = "{ 'projectId': 1, 'contentHash': 1 }")
public class ResearchSource {

    @Id
    private String id;

    @Indexed
    private String projectId;

    private String canonicalUrl;

    private String originalUrl;

    private String domain;

    private String title;

    private String author;

    private String publishedDate;

    private SourceType sourceType = SourceType.GENERAL;

    private int trustScore;

    private String contentHash;

    private String extractedText = "";

    private String excerpt = "";

    private int wordCount;

    private SourceFetchStatus fetchStatus = SourceFetchStatus.FETCHED;

    private String fetchError;

    private Instant fetchedAt;

    public ResearchSource() {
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

    public String getCanonicalUrl() {
        return canonicalUrl;
    }

    public void setCanonicalUrl(String canonicalUrl) {
        this.canonicalUrl = canonicalUrl;
    }

    public String getOriginalUrl() {
        return originalUrl;
    }

    public void setOriginalUrl(String originalUrl) {
        this.originalUrl = originalUrl;
    }

    public String getDomain() {
        return domain;
    }

    public void setDomain(String domain) {
        this.domain = domain;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getAuthor() {
        return author;
    }

    public void setAuthor(String author) {
        this.author = author;
    }

    public String getPublishedDate() {
        return publishedDate;
    }

    public void setPublishedDate(String publishedDate) {
        this.publishedDate = publishedDate;
    }

    public SourceType getSourceType() {
        return sourceType;
    }

    public void setSourceType(SourceType sourceType) {
        this.sourceType = sourceType != null ? sourceType : SourceType.GENERAL;
    }

    public int getTrustScore() {
        return trustScore;
    }

    public void setTrustScore(int trustScore) {
        this.trustScore = trustScore;
    }

    public String getContentHash() {
        return contentHash;
    }

    public void setContentHash(String contentHash) {
        this.contentHash = contentHash;
    }

    public String getExtractedText() {
        return extractedText;
    }

    public void setExtractedText(String extractedText) {
        this.extractedText = extractedText != null ? extractedText : "";
    }

    public String getExcerpt() {
        return excerpt;
    }

    public void setExcerpt(String excerpt) {
        this.excerpt = excerpt != null ? excerpt : "";
    }

    public int getWordCount() {
        return wordCount;
    }

    public void setWordCount(int wordCount) {
        this.wordCount = Math.max(0, wordCount);
    }

    public SourceFetchStatus getFetchStatus() {
        return fetchStatus;
    }

    public void setFetchStatus(SourceFetchStatus fetchStatus) {
        this.fetchStatus = fetchStatus != null ? fetchStatus : SourceFetchStatus.FETCHED;
    }

    public String getFetchError() {
        return fetchError;
    }

    public void setFetchError(String fetchError) {
        this.fetchError = fetchError;
    }

    public Instant getFetchedAt() {
        return fetchedAt;
    }

    public void setFetchedAt(Instant fetchedAt) {
        this.fetchedAt = fetchedAt;
    }
}
