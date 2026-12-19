package com.quillora.ai.provider;

import java.util.Locale;

public enum ProviderId {
    OPENAI("OpenAI", "AI"),
    ANTHROPIC("Anthropic Claude", "AI"),
    GEMINI("Google Gemini", "AI"),
    TAVILY_SEARCH("Tavily Search", "SEARCH"),
    GOOGLE_SEARCH("Google Search", "SEARCH");

    private final String displayName;
    private final String kind;

    ProviderId(String displayName, String kind) {
        this.displayName = displayName;
        this.kind = kind;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getKind() {
        return kind;
    }

    public String slug() {
        return name().toLowerCase(Locale.ROOT);
    }

    public static ProviderId fromSlug(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_');
        for (ProviderId id : values()) {
            if (id.name().equals(normalized)) {
                return id;
            }
        }
        return null;
    }
}
