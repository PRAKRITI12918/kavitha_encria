package com.quillora.service;

import com.quillora.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class TiptapContentProcessorTest {

    private final TiptapContentProcessor processor = new TiptapContentProcessor();

    @Test
    void extractsEmptyStringForEmptyOrTrailingEmptyParagraphDoc() {
        assertEquals("", processor.extractPlainText(null));
        assertEquals("", processor.extractPlainText(Map.of("type", "doc", "content", List.of())));

        Map<String, Object> trailingEmpty = Map.of(
                "type", "doc",
                "content", List.of(Map.of("type", "paragraph"))
        );
        assertEquals("", processor.extractPlainText(trailingEmpty));
        assertEquals(0, processor.countWords(processor.extractPlainText(trailingEmpty)));
    }

    @Test
    void extractsBlocksWithSingleNewlinesAndNoDuplicateBlankLines() {
        Map<String, Object> doc = Map.of(
                "type", "doc",
                "content", List.of(
                        Map.of("type", "heading", "attrs", Map.of("level", 1),
                                "content", List.of(Map.of("type", "text", "text", "Heading One"))),
                        Map.of("type", "paragraph"),
                        Map.of("type", "paragraph",
                                "content", List.of(
                                        Map.of("type", "text", "text", "First "),
                                        Map.of("type", "text", "text", "sentence.")
                                )),
                        Map.of("type", "paragraph")
                )
        );

        String plain = processor.extractPlainText(doc);
        assertEquals("Heading One\nFirst sentence.", plain);
        assertEquals(4, processor.countWords(plain));
    }

    @Test
    void handlesHardBreakAndNestedLists() {
        Map<String, Object> doc = Map.of(
                "type", "doc",
                "content", List.of(
                        Map.of("type", "paragraph",
                                "content", List.of(
                                        Map.of("type", "text", "text", "Line A"),
                                        Map.of("type", "hardBreak"),
                                        Map.of("type", "text", "text", "Line B")
                                )),
                        Map.of("type", "bulletList",
                                "content", List.of(
                                        Map.of("type", "listItem",
                                                "content", List.of(
                                                        Map.of("type", "paragraph",
                                                                "content", List.of(Map.of("type", "text", "text", "Parent"))),
                                                        Map.of("type", "orderedList",
                                                                "content", List.of(
                                                                        Map.of("type", "listItem",
                                                                                "content", List.of(
                                                                                        Map.of("type", "paragraph",
                                                                                                "content", List.of(Map.of("type", "text", "text", "Child One")))
                                                                                ))
                                                                ))
                                                ))
                                ))
                )
        );

        String plain = processor.extractPlainText(doc);
        assertEquals("Line A\nLine B\nParent\nChild One", plain);
        assertEquals(7, processor.countWords(plain));
    }

    @Test
    void rejectsDocumentsNestedDeeperThanFiftyLevels() {
        Map<String, Object> node = new HashMap<>();
        node.put("type", "paragraph");
        for (int i = 0; i < 55; i++) {
            Map<String, Object> wrapper = new HashMap<>();
            wrapper.put("type", i == 54 ? "doc" : "blockquote");
            wrapper.put("content", List.of(node));
            node = wrapper;
        }

        Map<String, Object> deepDoc = node;
        assertThrows(BadRequestException.class, () -> processor.validateContentJson(deepDoc));
    }

    @Test
    void createsTruncatedExcerptWithEllipsis() {
        String text = "a".repeat(185);
        String excerpt = processor.createExcerpt(text);
        assertEquals(181, excerpt.length());
        assertEquals("a".repeat(180) + "…", excerpt);
    }
}
