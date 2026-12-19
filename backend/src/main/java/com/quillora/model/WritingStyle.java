package com.quillora.model;

public enum WritingStyle {
    CLEAR_AND_CONCISE("Clear and concise"),
    EDITORIAL_ESSAY("Editorial essay"),
    TECHNICAL_GUIDE("Technical guide"),
    NARRATIVE("Narrative"),
    PERSUASIVE("Persuasive");

    private final String label;

    WritingStyle(String label) {
        this.label = label;
    }

    public String getLabel() {
        return label;
    }
}
