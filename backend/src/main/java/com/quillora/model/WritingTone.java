package com.quillora.model;

public enum WritingTone {
    NEUTRAL("Neutral"),
    PROFESSIONAL("Professional"),
    CONVERSATIONAL("Conversational"),
    ANALYTICAL("Analytical"),
    STORYTELLING("Storytelling");

    private final String label;

    WritingTone(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
