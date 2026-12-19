package com.quillora.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "quillora.research")
public class ResearchSafetyProperties {

    private int maxSearchQueries = 3;
    private int maxSourcesPerRun = 6;
    private int maxSourceChars = 12000;
    private int fetchConnectTimeoutSeconds = 8;
    private int fetchReadTimeoutSeconds = 12;
    private int maxFetchBytes = 1572864;
    private int maxBriefOutputTokens = 2500;
    private int maxDraftOutputTokens = 4000;

    public int getMaxSearchQueries() {
        return maxSearchQueries;
    }

    public void setMaxSearchQueries(int maxSearchQueries) {
        this.maxSearchQueries = Math.max(1, maxSearchQueries);
    }

    public int getMaxSourcesPerRun() {
        return maxSourcesPerRun;
    }

    public void setMaxSourcesPerRun(int maxSourcesPerRun) {
        this.maxSourcesPerRun = Math.max(1, maxSourcesPerRun);
    }

    public int getMaxSourceChars() {
        return maxSourceChars;
    }

    public void setMaxSourceChars(int maxSourceChars) {
        this.maxSourceChars = Math.max(500, maxSourceChars);
    }

    public int getFetchConnectTimeoutSeconds() {
        return fetchConnectTimeoutSeconds;
    }

    public void setFetchConnectTimeoutSeconds(int fetchConnectTimeoutSeconds) {
        this.fetchConnectTimeoutSeconds = Math.max(1, fetchConnectTimeoutSeconds);
    }

    public int getFetchReadTimeoutSeconds() {
        return fetchReadTimeoutSeconds;
    }

    public void setFetchReadTimeoutSeconds(int fetchReadTimeoutSeconds) {
        this.fetchReadTimeoutSeconds = Math.max(1, fetchReadTimeoutSeconds);
    }

    public int getMaxFetchBytes() {
        return maxFetchBytes;
    }

    public void setMaxFetchBytes(int maxFetchBytes) {
        this.maxFetchBytes = Math.max(1024, maxFetchBytes);
    }

    public int getMaxBriefOutputTokens() {
        return maxBriefOutputTokens;
    }

    public void setMaxBriefOutputTokens(int maxBriefOutputTokens) {
        this.maxBriefOutputTokens = Math.max(256, maxBriefOutputTokens);
    }

    public int getMaxDraftOutputTokens() {
        return maxDraftOutputTokens;
    }

    public void setMaxDraftOutputTokens(int maxDraftOutputTokens) {
        this.maxDraftOutputTokens = Math.max(512, maxDraftOutputTokens);
    }
}
