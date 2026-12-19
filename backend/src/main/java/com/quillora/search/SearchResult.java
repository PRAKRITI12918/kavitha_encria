package com.quillora.search;

public record SearchResult(
        String url,
        String title,
        String snippet,
        String displayLink
) {
}
