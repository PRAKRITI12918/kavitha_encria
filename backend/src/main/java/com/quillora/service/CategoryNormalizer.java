package com.quillora.service;

import com.quillora.exception.BadRequestException;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.Locale;

@Component
public class CategoryNormalizer {

    public static final String DEFAULT_CATEGORY = "General";
    public static final int MAX_CATEGORY_LENGTH = 60;
    public static final int MAX_CONTENT_LENGTH = 10_000;

    public String normalizeDisplay(String rawCategory) {
        if (rawCategory == null) {
            return DEFAULT_CATEGORY;
        }
        String collapsed = collapseUnicodeWhitespace(rawCategory);
        if (collapsed.isEmpty()) {
            return DEFAULT_CATEGORY;
        }
        if (collapsed.length() > MAX_CATEGORY_LENGTH) {
            throw new BadRequestException("Category must be at most " + MAX_CATEGORY_LENGTH + " characters");
        }
        return collapsed;
    }

    public String toKey(String normalizedCategory) {
        return normalizedCategory.toLowerCase(Locale.ROOT);
    }

    public String normalizeFilterKeyOrNull(String rawFilter) {
        if (rawFilter == null) {
            return null;
        }
        String collapsed = collapseUnicodeWhitespace(rawFilter);
        if (collapsed.isEmpty()) {
            return null;
        }
        if (collapsed.length() > MAX_CATEGORY_LENGTH) {
            throw new BadRequestException("Category filter must be at most " + MAX_CATEGORY_LENGTH + " characters");
        }
        return toKey(collapsed);
    }

    public String normalizeContent(String rawContent) {
        if (rawContent == null) {
            throw new BadRequestException("Content is required");
        }
        String stripped = stripUnicodeWhitespace(rawContent);
        if (stripped.isEmpty()) {
            throw new BadRequestException("Content is required");
        }
        if (stripped.length() > MAX_CONTENT_LENGTH) {
            throw new BadRequestException("Content must be at most " + MAX_CONTENT_LENGTH + " characters");
        }
        return stripped;
    }

    private String collapseUnicodeWhitespace(String input) {
        String nfc = Normalizer.normalize(input, Normalizer.Form.NFC);
        StringBuilder sb = new StringBuilder(nfc.length());
        boolean inWhitespace = false;
        int i = 0;
        while (i < nfc.length()) {
            int cp = nfc.codePointAt(i);
            int charCount = Character.charCount(cp);
            if (isAnyWhitespace(cp)) {
                if (sb.length() > 0 && !inWhitespace) {
                    sb.append(' ');
                }
                inWhitespace = true;
            } else {
                sb.appendCodePoint(cp);
                inWhitespace = false;
            }
            i += charCount;
        }
        if (sb.length() > 0 && sb.charAt(sb.length() - 1) == ' ') {
            sb.setLength(sb.length() - 1);
        }
        return sb.toString();
    }

    private String stripUnicodeWhitespace(String input) {
        int start = 0;
        int end = input.length();
        while (start < end) {
            int cp = input.codePointAt(start);
            if (!isAnyWhitespace(cp)) {
                break;
            }
            start += Character.charCount(cp);
        }
        while (end > start) {
            int cp = input.codePointBefore(end);
            if (!isAnyWhitespace(cp)) {
                break;
            }
            end -= Character.charCount(cp);
        }
        return input.substring(start, end);
    }

    private boolean isAnyWhitespace(int codePoint) {
        return Character.isWhitespace(codePoint) || Character.isSpaceChar(codePoint);
    }
}
