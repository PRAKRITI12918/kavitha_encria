package com.quillora.search;

import com.quillora.config.ResearchSafetyProperties;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HtmlContentExtractorTest {

    @Test
    void stripsNavigationAndScriptsAndPreservesCodeBlocksAndMetadata() {
        ResearchSafetyProperties props = new ResearchSafetyProperties();
        props.setMaxSourceChars(5000);
        HtmlContentExtractor extractor = new HtmlContentExtractor(props);

        String html = """
                <html>
                  <head>
                    <title>Collections Guide - Docs</title>
                    <meta name="author" content="Oracle Docs Team" />
                    <meta property="article:published_time" content="2026-01-15" />
                  </head>
                  <body>
                    <nav>Home | Sign In | Cookie Banner</nav>
                    <script>alert('xss')</script>
                    <main>
                      <h1>Java Collections Framework</h1>
                      <p>A collection represents a group of objects known as elements. Always inspect interface guarantees before picking a concrete implementation.</p>
                      <pre><code>List&lt;String&gt; items = List.of("a", "b");</code></pre>
                    </main>
                    <footer>Copyright 2026</footer>
                  </body>
                </html>
                """;

        HtmlContentExtractor.ExtractedSourceContent out = extractor.extract(html, "text/html", "https://docs.oracle.com/collections");
        assertEquals("Collections Guide - Docs", out.title());
        assertEquals("Oracle Docs Team", out.author());
        assertEquals("2026-01-15", out.publishedDate());
        assertTrue(out.extractedText().contains("Java Collections Framework"));
        assertTrue(out.extractedText().contains("List<String> items = List.of(\"a\", \"b\");"));
        assertFalse(out.extractedText().contains("Cookie Banner"));
        assertFalse(out.extractedText().contains("alert('xss')"));
        assertTrue(out.wordCount() > 10);
        assertEquals(64, out.contentHash().length());
    }
}
