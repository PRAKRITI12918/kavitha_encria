package com.quillora.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "quillora.search")
public class SearchProperties {

    private TavilySearchConfig tavily = new TavilySearchConfig();
    private GoogleSearchConfig google = new GoogleSearchConfig();

    public TavilySearchConfig getTavily() {
        return tavily;
    }

    public void setTavily(TavilySearchConfig tavily) {
        this.tavily = tavily != null ? tavily : new TavilySearchConfig();
    }

    public GoogleSearchConfig getGoogle() {
        return google;
    }

    public void setGoogle(GoogleSearchConfig google) {
        this.google = google != null ? google : new GoogleSearchConfig();
    }

    public static class TavilySearchConfig {
        private String apiKey = "";
        private String baseUrl = "https://api.tavily.com";
        private String searchDepth = "basic";
        private int timeoutSeconds = 15;
        private int maxResultsPerQuery = 5;

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey != null ? apiKey.trim() : "";
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl != null ? baseUrl.trim() : "";
        }

        public String getSearchDepth() {
            return searchDepth;
        }

        public void setSearchDepth(String searchDepth) {
            this.searchDepth = searchDepth != null ? searchDepth.trim() : "basic";
        }

        public int getTimeoutSeconds() {
            return timeoutSeconds;
        }

        public void setTimeoutSeconds(int timeoutSeconds) {
            this.timeoutSeconds = timeoutSeconds > 0 ? timeoutSeconds : 15;
        }

        public int getMaxResultsPerQuery() {
            return maxResultsPerQuery;
        }

        public void setMaxResultsPerQuery(int maxResultsPerQuery) {
            this.maxResultsPerQuery = maxResultsPerQuery > 0 ? maxResultsPerQuery : 5;
        }

        public boolean isConfigured() {
            return apiKey != null && !apiKey.isBlank();
        }

        @Override
        public String toString() {
            return "TavilySearchConfig{configured=" + isConfigured()
                    + ", baseUrl='" + baseUrl + "', searchDepth='" + searchDepth + "'}";
        }
    }

    public static class GoogleSearchConfig {
        private String apiKey = "";
        private String engineId = "";
        private String baseUrl = "https://www.googleapis.com/customsearch/v1";
        private int timeoutSeconds = 12;
        private int maxResultsPerQuery = 5;

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey != null ? apiKey.trim() : "";
        }

        public String getEngineId() {
            return engineId;
        }

        public void setEngineId(String engineId) {
            this.engineId = engineId != null ? engineId.trim() : "";
        }

        public String getBaseUrl() {
            return baseUrl;
        }

        public void setBaseUrl(String baseUrl) {
            this.baseUrl = baseUrl != null ? baseUrl.trim() : "";
        }

        public int getTimeoutSeconds() {
            return timeoutSeconds;
        }

        public void setTimeoutSeconds(int timeoutSeconds) {
            this.timeoutSeconds = timeoutSeconds > 0 ? timeoutSeconds : 12;
        }

        public int getMaxResultsPerQuery() {
            return maxResultsPerQuery;
        }

        public void setMaxResultsPerQuery(int maxResultsPerQuery) {
            this.maxResultsPerQuery = maxResultsPerQuery > 0 ? maxResultsPerQuery : 5;
        }

        public boolean isConfigured() {
            return apiKey != null && !apiKey.isBlank() && engineId != null && !engineId.isBlank();
        }

        @Override
        public String toString() {
            return "GoogleSearchConfig{configured=" + isConfigured() + ", baseUrl='" + baseUrl + "'}";
        }
    }
}
