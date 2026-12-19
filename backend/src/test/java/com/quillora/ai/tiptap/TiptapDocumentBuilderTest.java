package com.quillora.ai.tiptap;

import com.quillora.model.ResearchSource;
import com.quillora.service.TiptapContentProcessor;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TiptapDocumentBuilderTest {

    @Test
    void convertsStructuredDraftIntoValidTiptapJsonWithSafeReferencesAndStripsBadSourceIds() {
        TiptapContentProcessor processor = new TiptapContentProcessor();
        TiptapDocumentBuilder builder = new TiptapDocumentBuilder(JsonMapper.builder().build(), processor);

        ResearchSource source = new ResearchSource();
        source.setId("src-1");
        source.setTitle("Java List Docs");
        source.setDomain("docs.oracle.com");
        source.setCanonicalUrl("https://docs.oracle.com/javase/list");

        String aiJson = """
                {
                  "title": "Mastering Java Lists",
                  "introParagraphs": ["Lists keep ordered elements clearly accessible."],
                  "sections": [
                    {
                      "headingLevel": 2,
                      "heading": "ArrayList vs LinkedList",
                      "blocks": [
                        {"type": "paragraph", "language": "", "text": "Choose ArrayList for random reads.", "items": []},
                        {"type": "codeBlock", "language": "java", "text": "List<String> names = List.of(\\"Asha\\");", "items": []},
                        {"type": "bulletList", "language": "", "text": "", "items": ["Fast index lookup", "Dynamic resizing"]},
                        {"type": "blockquote", "language": "", "text": "Program to interfaces first.", "items": []}
                      ],
                      "sourceIds": ["src-1", "src-missing"]
                    }
                  ]
                }
                """;

        TiptapDocumentBuilder.BuiltDraftDocument built =
                builder.buildFromStructuredJson(aiJson, "Fallback", Map.of("src-1", source));

        assertEquals("Mastering Java Lists", built.title());
        assertEquals(List.of("src-1"), built.citedSourceIds());
        processor.validateContentJson(built.contentJson());

        String plain = processor.extractPlainText(built.contentJson());
        assertTrue(plain.contains("ArrayList vs LinkedList"));
        assertTrue(plain.contains("Fast index lookup"));
        assertTrue(plain.contains("References"));
        assertTrue(plain.contains("Java List Docs"));
        assertFalse(plain.contains("src-missing"));
    }
}
