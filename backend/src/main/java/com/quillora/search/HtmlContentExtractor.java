package com.quillora.search;

import com.quillora.config.ResearchSafetyProperties;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.select.Elements;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;

@Component
public class HtmlContentExtractor {

    private static final int EXCERPT_CHARS = 240;

    public record ExtractedSourceContent(
            String title,
            String author,
            String publishedDate,
            String extractedText,
            String excerpt,
            int wordCount,
            String contentHash
    ) {
    }

    private final ResearchSafetyProperties safetyProperties;

    public HtmlContentExtractor(ResearchSafetyProperties safetyProperties) {
        this.safetyProperties = safetyProperties;
    }

    public ExtractedSourceContent extract(String rawBody, String contentType, String fallbackUrl) {
        String safeBody = rawBody != null ? rawBody : "";
        if ("text/plain".equalsIgnoreCase(contentType)) {
            return buildResult("", "", "", safeBody, fallbackUrl);
        }

        Document doc = Jsoup.parse(safeBody, fallbackUrl != null ? fallbackUrl : "");
        String title = extractTitle(doc);
        String author = firstNonBlank(
                doc.select("meta[name=author]").attr("content"),
                doc.select("meta[property=article:author]").attr("content")
        );
        String publishedDate = firstNonBlank(
                doc.select("meta[property=article:published_time]").attr("content"),
                doc.select("meta[name=date]").attr("content"),
                doc.select("time[datetime]").attr("datetime")
        );

        doc.select("script, style, noscript, svg, nav, footer, aside, form, iframe, button").remove();

        Element root = selectMainContainer(doc);
        String structuredText = renderBlocks(root);
        return buildResult(title, author, publishedDate, structuredText, fallbackUrl);
    }

    private String extractTitle(Document doc) {
        String ogTitle = doc.select("meta[property=og:title]").attr("content").trim();
        String title = doc.title() != null ? doc.title().trim() : "";
        if (!title.isEmpty()) {
            return title;
        }
        if (!ogTitle.isEmpty()) {
            return ogTitle;
        }
        Element h1 = doc.selectFirst("h1");
        return h1 != null ? h1.text().trim() : "";
    }

    private Element selectMainContainer(Document doc) {
        for (String selector : List.of("main", "article", "[role=main]")) {
            Element candidate = doc.selectFirst(selector);
            if (candidate != null && candidate.text().trim().length() >= 120) {
                return candidate;
            }
        }
        return doc.body() != null ? doc.body() : doc;
    }

    private String renderBlocks(Element root) {
        if (root == null) {
            return "";
        }
        List<String> lines = new ArrayList<>();
        Elements blocks = root.select("h1, h2, h3, h4, p, li, blockquote, pre");
        if (blocks.isEmpty()) {
            return normalizeWhitespace(root.text());
        }

        for (Element el : blocks) {
            if ("pre".equals(el.tagName())) {
                String code = el.wholeText().strip();
                if (!code.isEmpty()) {
                    lines.add("```\n" + code + "\n```");
                }
                continue;
            }
            if (el.closest("pre") != null) {
                continue;
            }
            if ("p".equals(el.tagName()) && (el.closest("li") != null || el.closest("blockquote") != null)) {
                continue;
            }
            String text = el.text().replaceAll("\\s+", " ").trim();
            if (text.isEmpty()) {
                continue;
            }
            switch (el.tagName()) {
                case "h1", "h2", "h3", "h4" -> lines.add("## " + text);
                case "li" -> lines.add("- " + text);
                case "blockquote" -> lines.add("> " + text);
                default -> lines.add(text);
            }
        }
        return String.join("\n\n", lines);
    }

    private ExtractedSourceContent buildResult(
            String title,
            String author,
            String publishedDate,
            String rawText,
            String fallbackUrl
    ) {
        String normalized = normalizeWhitespace(rawText);
        int maxChars = safetyProperties.getMaxSourceChars();
        String capped = normalized.length() > maxChars ? normalized.substring(0, maxChars).trim() : normalized;

        String resolvedTitle = (title != null && !title.isBlank())
                ? title.trim()
                : (fallbackUrl != null ? fallbackUrl : "Untitled source");
        String excerpt = capped.length() <= EXCERPT_CHARS
                ? capped
                : capped.substring(0, EXCERPT_CHARS).trim() + "…";
        int words = capped.isBlank() ? 0 : capped.split("\\s+").length;

        return new ExtractedSourceContent(
                resolvedTitle,
                author != null ? author.trim() : "",
                publishedDate != null ? publishedDate.trim() : "",
                capped,
                excerpt,
                words,
                sha256Hex(capped)
        );
    }

    private String normalizeWhitespace(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        return value.replace("\r\n", "\n")
                .replaceAll("[\\t\\x0B\\f ]+", " ")
                .replaceAll("\\n{3,}", "\n\n")
                .trim();
    }

    private String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.isBlank()) {
                return value.trim();
            }
        }
        return "";
    }

    static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
