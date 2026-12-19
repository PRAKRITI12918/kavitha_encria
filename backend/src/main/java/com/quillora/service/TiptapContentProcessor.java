package com.quillora.service;

import com.quillora.exception.BadRequestException;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
public class TiptapContentProcessor {

    public static final int MAX_CONTENT_BYTES = 2 * 1024 * 1024;
    public static final int MAX_NESTING_DEPTH = 50;
    public static final int EXCERPT_MAX_CHARS = 180;

    private static final Set<String> CONTAINER_NODES = Set.of(
            "doc", "bulletList", "orderedList", "listItem", "blockquote", "taskList", "taskItem"
    );

    private final JsonMapper jsonMapper;

    public TiptapContentProcessor(JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
    }

    public TiptapContentProcessor() {
        this(JsonMapper.builder().build());
    }

    public void validateContentJson(Map<String, Object> contentJson) {
        if (contentJson == null) {
            throw new BadRequestException("contentJson is required");
        }
        Object type = contentJson.get("type");
        if (!"doc".equals(type)) {
            throw new BadRequestException("contentJson must be a Tiptap document with type 'doc'");
        }
        try {
            byte[] serialized = jsonMapper.writeValueAsString(contentJson).getBytes(StandardCharsets.UTF_8);
            if (serialized.length > MAX_CONTENT_BYTES) {
                throw new BadRequestException("contentJson exceeds maximum allowed size of 2 MB");
            }
        } catch (JacksonException ex) {
            throw new BadRequestException("contentJson could not be serialized");
        }
        validateMaxDepth(contentJson);
    }

    private void validateMaxDepth(Map<String, Object> root) {
        record NodeDepth(Object node, int depth) {}
        Deque<NodeDepth> stack = new ArrayDeque<>();
        stack.push(new NodeDepth(root, 1));
        while (!stack.isEmpty()) {
            NodeDepth current = stack.pop();
            if (current.depth() > MAX_NESTING_DEPTH) {
                throw new BadRequestException("contentJson exceeds maximum nesting depth of " + MAX_NESTING_DEPTH);
            }
            if (current.node() instanceof Map<?, ?> map) {
                Object contentObj = map.get("content");
                if (contentObj instanceof List<?> children) {
                    for (Object child : children) {
                        stack.push(new NodeDepth(child, current.depth() + 1));
                    }
                }
            }
        }
    }

    public String extractPlainText(Map<String, Object> contentJson) {
        if (contentJson == null || contentJson.isEmpty()) {
            return "";
        }
        List<String> blocks = new ArrayList<>();
        extractBlocks(contentJson, blocks, 1);
        if (blocks.isEmpty()) {
            return "";
        }
        String joined = String.join("\n", blocks);
        return joined.replaceAll("\\n{2,}", "\n").trim();
    }

    public int countWords(String plainText) {
        if (plainText == null || plainText.isBlank()) {
            return 0;
        }
        String trimmed = plainText.trim();
        if (trimmed.isEmpty()) {
            return 0;
        }
        return trimmed.split("\\s+").length;
    }

    public String createExcerpt(String plainText) {
        if (plainText == null || plainText.isBlank()) {
            return "";
        }
        String trimmed = plainText.trim();
        if (trimmed.length() <= EXCERPT_MAX_CHARS) {
            return trimmed;
        }
        return trimmed.substring(0, EXCERPT_MAX_CHARS) + "…";
    }

    private void extractBlocks(Object nodeObj, List<String> blocks, int depth) {
        if (depth > MAX_NESTING_DEPTH || !(nodeObj instanceof Map<?, ?> node)) {
            return;
        }
        String type = asString(node.get("type"));
        if ("horizontalRule".equals(type)) {
            return;
        }
        if ("text".equals(type)) {
            String text = asString(node.get("text"));
            if (text != null && !text.isBlank()) {
                blocks.add(text);
            }
            return;
        }
        if ("hardBreak".equals(type)) {
            return;
        }

        Object contentObj = node.get("content");
        if (!(contentObj instanceof List<?> children)) {
            return;
        }

        if (CONTAINER_NODES.contains(type) || containsChildBlock(children)) {
            for (Object child : children) {
                extractBlocks(child, blocks, depth + 1);
            }
            return;
        }

        StringBuilder sb = new StringBuilder();
        for (Object child : children) {
            extractInline(child, sb, depth + 1);
        }
        String normalized = sb.toString().replaceAll("\\n{2,}", "\n");
        if (!normalized.isBlank()) {
            blocks.add(stripEdgeNewlines(normalized));
        }
    }

    private boolean containsChildBlock(List<?> children) {
        for (Object child : children) {
            if (child instanceof Map<?, ?> childMap) {
                String childType = asString(childMap.get("type"));
                if (childType != null && !"text".equals(childType) && !"hardBreak".equals(childType)) {
                    return true;
                }
            }
        }
        return false;
    }

    private void extractInline(Object nodeObj, StringBuilder sb, int depth) {
        if (depth > MAX_NESTING_DEPTH || !(nodeObj instanceof Map<?, ?> node)) {
            return;
        }
        String type = asString(node.get("type"));
        if ("text".equals(type)) {
            String text = asString(node.get("text"));
            if (text != null) {
                sb.append(text);
            }
            return;
        }
        if ("hardBreak".equals(type)) {
            sb.append('\n');
            return;
        }
        Object contentObj = node.get("content");
        if (contentObj instanceof List<?> children) {
            for (Object child : children) {
                extractInline(child, sb, depth + 1);
            }
        }
    }

    private String stripEdgeNewlines(String value) {
        int start = 0;
        int end = value.length();
        while (start < end && value.charAt(start) == '\n') {
            start++;
        }
        while (end > start && value.charAt(end - 1) == '\n') {
            end--;
        }
        return value.substring(start, end);
    }

    private String asString(Object value) {
        return value instanceof String s ? s : null;
    }
}
