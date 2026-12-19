package com.quillora.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "quillora.ai")
public class AiProperties {

    private double dailyCapUsd = 2.00;
    private double maxRunCostUsd = 0.25;
    private ProviderConfig openai = new ProviderConfig();
    private ProviderConfig anthropic = new ProviderConfig();
    private ProviderConfig gemini = new ProviderConfig();

    public double getDailyCapUsd() {
        return dailyCapUsd;
    }

    public void setDailyCapUsd(double dailyCapUsd) {
        this.dailyCapUsd = dailyCapUsd;
    }

    public double getMaxRunCostUsd() {
        return maxRunCostUsd;
    }

    public void setMaxRunCostUsd(double maxRunCostUsd) {
        this.maxRunCostUsd = maxRunCostUsd;
    }

    public ProviderConfig getOpenai() {
        return openai;
    }

    public void setOpenai(ProviderConfig openai) {
        this.openai = openai != null ? openai : new ProviderConfig();
    }

    public ProviderConfig getAnthropic() {
        return anthropic;
    }

    public void setAnthropic(ProviderConfig anthropic) {
        this.anthropic = anthropic != null ? anthropic : new ProviderConfig();
    }

    public ProviderConfig getGemini() {
        return gemini;
    }

    public void setGemini(ProviderConfig gemini) {
        this.gemini = gemini != null ? gemini : new ProviderConfig();
    }

    public static class ProviderConfig {
        private String apiKey = "";
        private String model = "";
        private String baseUrl = "";
        private int timeoutSeconds = 45;
        private double inputCostPer1mTokens = 0.0;
        private double outputCostPer1mTokens = 0.0;

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey != null ? apiKey.trim() : "";
        }

        public String getModel() {
            return model;
        }

        public void setModel(String model) {
            this.model = model != null ? model.trim() : "";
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
            this.timeoutSeconds = timeoutSeconds > 0 ? timeoutSeconds : 45;
        }

        public double getInputCostPer1mTokens() {
            return inputCostPer1mTokens;
        }

        public void setInputCostPer1mTokens(double inputCostPer1mTokens) {
            this.inputCostPer1mTokens = Math.max(0.0, inputCostPer1mTokens);
        }

        public double getOutputCostPer1mTokens() {
            return outputCostPer1mTokens;
        }

        public void setOutputCostPer1mTokens(double outputCostPer1mTokens) {
            this.outputCostPer1mTokens = Math.max(0.0, outputCostPer1mTokens);
        }

        public boolean hasApiKey() {
            return apiKey != null && !apiKey.isBlank();
        }

        @Override
        public String toString() {
            return "ProviderConfig{model='" + model + "', baseUrl='" + baseUrl + "', configured=" + hasApiKey() + "}";
        }
    }
}
