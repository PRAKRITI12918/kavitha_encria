package com.quillora.ai.tiptap;

import com.quillora.model.ResearchSource;
import com.quillora.service.TiptapContentProcessor;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Component
public class TiptapDocumentBuilder {

    public record BuiltDraftDocument(
            String title,
            Map<String, Object> contentJson,
            List<String> citedSourceIds
    ) {
    }

    private final JsonMapper jsonMapper;
    private final TiptapContentProcessor contentProcessor;

    public TiptapDocumentBuilder(JsonMapper jsonMapper, TiptapContentProcessor contentProcessor) {
        this.jsonMapper = jsonMapper;
        this.contentProcessor = contentProcessor;
    }

    public BuiltDraftDocument buildFromStructuredJson(
            String rawJson,
            String fallbackTitle,
            Map<String, ResearchSource> verifiedSourcesById
    ) {
        JsonNode root;
        try {
            root = jsonMapper.readTree(rawJson);
        } catch (Exception ex) {
            throw new IllegalStateException("AI returned invalid draft JSON structure", ex);
        }

        String title = root.path("title").asString("").trim();
        if (title.isEmpty()) {
            title = (fallbackTitle != null && !fallbackTitle.isBlank()) ? fallbackTitle.trim() : "Untitled Draft";
        }
        if (title.length() > 200) {
            title = title.substring(0, 200).trim();
        }

        List<Map<String, Object>> docContent = new ArrayList<>();
        Set<String> citedSourceIds = new LinkedHashSet<>();

        if (root.path("introParagraphs").isArray()) {
            for (JsonNode p : root.path("introParagraphs")) {
                String text = p.asString("").trim();
                if (!text.isEmpty()) {
                    docContent.add(paragraphNode(text));
                }
            }
        }

        if (root.path("sections").isArray()) {
            for (JsonNode section : root.path("sections")) {
                String heading = section.path("heading").asString("").trim();
                int level = section.path("headingLevel").asInt(2);
                int safeLevel = (level >= 1 && level <= 3) ? level : 2;
                if (!heading.isEmpty()) {
                    docContent.add(headingNode(safeLevel, heading));
                }

                if (section.path("blocks").isArray()) {
                    for (JsonNode block : section.path("blocks")) {
                        Map<String, Object> node = convertBlock(block);
                        if (node != null) {
                            docContent.add(node);
                        }
                    }
                }

                if (section.path("sourceIds").isArray()) {
                    for (JsonNode idNode : section.path("sourceIds")) {
                        String sourceId = idNode.asString("").trim();
                        if (verifiedSourcesById.containsKey(sourceId)) {
                            citedSourceIds.add(sourceId);
                        }
                    }
                }
            }
        }

        if (docContent.isEmpty()) {
            docContent.add(paragraphNode("Draft outline generated from research brief."));
        }

        appendReferencesSection(docContent, citedSourceIds, verifiedSourcesById);

        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("type", "doc");
        doc.put("content", docContent);

        contentProcessor.validateContentJson(doc);
        return new BuiltDraftDocument(title, doc, new ArrayList<>(citedSourceIds));
    }

    private void appendReferencesSection(
            List<Map<String, Object>> docContent,
            Set<String> citedSourceIds,
            Map<String, ResearchSource> verifiedSourcesById
    ) {
        List<ResearchSource> references = new ArrayList<>();
        for (String id : citedSourceIds) {
            ResearchSource src = verifiedSourcesById.get(id);
            if (src != null && isSafeHttpUrl(src.getCanonicalUrl())) {
                references.add(src);
            }
        }
        if (references.isEmpty()) {
            for (ResearchSource src : verifiedSourcesById.values()) {
                if (src != null && isSafeHttpUrl(src.getCanonicalUrl())) {
                    references.add(src);
                    if (src.getId() != null) {
                        citedSourceIds.add(src.getId());
                    }
                }
            }
        }
        if (references.isEmpty()) {
            return;
        }

        docContent.add(headingNode(2, "References"));
        List<Map<String, Object>> listItems = new ArrayList<>();
        for (ResearchSource src : references) {
            String label = (src.getTitle() != null && !src.getTitle().isBlank())
                    ? src.getTitle().trim()
                    : src.getCanonicalUrl();
            List<Map<String, Object>> inlineNodes = new ArrayList<>();
            inlineNodes.add(linkTextNode(label, src.getCanonicalUrl()));
            if (src.getDomain() != null && !src.getDomain().isBlank()) {
                inlineNodes.add(textNode(" — " + src.getDomain().trim()));
            }
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("type", "paragraph");
            p.put("content", inlineNodes);

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("type", "listItem");
            item.put("content", List.of(p));
            listItems.add(item);
        }
        Map<String, Object> bulletList = new LinkedHashMap<>();
        bulletList.put("type", "bulletList");
        bulletList.put("content", listItems);
        docContent.add(bulletList);
    }

    private Map<String, Object> convertBlock(JsonNode block) {
        String type = block.path("type").asString("paragraph").trim();
        return switch (type) {
            case "codeBlock" -> {
                String code = block.path("text").asString("");
                if (code.isBlank()) {
                    yield null;
                }
                Map<String, Object> node = new LinkedHashMap<>();
                node.put("type", "codeBlock");
                String lang = block.path("language").asString("").trim();
                if (!lang.isEmpty()) {
                    node.put("attrs", Map.of("language", lang));
                }
                node.put("content", List.of(textNode(code)));
                yield node;
            }
            case "bulletList", "orderedList" -> {
                List<Map<String, Object>> items = new ArrayList<>();
                if (block.path("items").isArray()) {
                    for (JsonNode itemNode : block.path("items")) {
                        String text = itemNode.asString("").trim();
                        if (!text.isEmpty()) {
                            Map<String, Object> item = new LinkedHashMap<>();
                            item.put("type", "listItem");
                            item.put("content", List.of(paragraphNode(text)));
                            items.add(item);
                        }
                    }
                }
                if (items.isEmpty()) {
                    yield null;
                }
                Map<String, Object> listNode = new LinkedHashMap<>();
                listNode.put("type", type);
                listNode.put("content", items);
                yield listNode;
            }
            case "blockquote" -> {
                String text = block.path("text").asString("").trim();
                if (text.isEmpty()) {
                    yield null;
                }
                Map<String, Object> quote = new LinkedHashMap<>();
                quote.put("type", "blockquote");
                quote.put("content", List.of(paragraphNode(text)));
                yield quote;
            }
            default -> {
                String text = block.path("text").asString("").trim();
                yield text.isEmpty() ? null : paragraphNode(text);
            }
        };
    }

    private Map<String, Object> headingNode(int level, String text) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("type", "heading");
        node.put("attrs", Map.of("level", level));
        node.put("content", List.of(textNode(text)));
        return node;
    }

    private Map<String, Object> paragraphNode(String text) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("type", "paragraph");
        node.put("content", List.of(textNode(text)));
        return node;
    }

    private Map<String, Object> textNode(String text) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("type", "text");
        node.put("text", text);
        return node;
    }

    private Map<String, Object> linkTextNode(String text, String href) {
        Map<String, Object> linkMark = new LinkedHashMap<>();
        linkMark.put("type", "link");
        linkMark.put("attrs", Map.of(
                "href", href,
                "target", "_blank",
                "rel", "noopener noreferrer"
        ));
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("type", "text");
        node.put("text", text);
        node.put("marks", List.of(linkMark));
        return node;
    }

    private boolean isSafeHttpUrl(String url) {
        if (url == null || url.isBlank()) {
            return false;
        }
        try {
            URI uri = URI.create(url.trim());
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
            return ("http".equals(scheme) || "https".equals(scheme)) && uri.getHost() != null;
        } catch (Exception ex) {
            return false;
        }
    }
}
