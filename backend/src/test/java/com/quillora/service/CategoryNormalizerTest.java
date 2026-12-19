package com.quillora.service;

import com.quillora.exception.BadRequestException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CategoryNormalizerTest {

    private final CategoryNormalizer normalizer = new CategoryNormalizer();

    @Test
    void trimsAndCollapsesAsciiAndUnicodeWhitespace() {
        String raw = " \u00A0Deep\u2003\t  Work\u3000Notes \n ";
        assertEquals("Deep Work Notes", normalizer.normalizeDisplay(raw));
        assertEquals("deep work notes", normalizer.toKey(normalizer.normalizeDisplay(raw)));
    }

    @Test
    void normalizesComposedAndDecomposedAccentsEqually() {
        String composed = "R&D #1 \u00E9";
        String decomposed = "R&D #1 e\u0301";
        String normComposed = normalizer.normalizeDisplay(composed);
        String normDecomposed = normalizer.normalizeDisplay(decomposed);
        assertEquals(normComposed, normDecomposed);
        assertEquals(normalizer.toKey(normComposed), normalizer.toKey(normDecomposed));
    }

    @Test
    void defaultsNullOrBlankCategoryToGeneral() {
        assertEquals("General", normalizer.normalizeDisplay(null));
        assertEquals("General", normalizer.normalizeDisplay("   \u00A0\t "));
        assertNull(normalizer.normalizeFilterKeyOrNull("   \u00A0 "));
    }

    @Test
    void enforcesMax60CharsAfterNormalization() {
        String sixtyWithPadding = "  " + "a".repeat(60) + "  ";
        assertEquals("a".repeat(60), normalizer.normalizeDisplay(sixtyWithPadding));

        String sixtyOne = "a".repeat(61);
        assertThrows(BadRequestException.class, () -> normalizer.normalizeDisplay(sixtyOne));
        assertThrows(BadRequestException.class, () -> normalizer.normalizeFilterKeyOrNull(sixtyOne));
    }

    @Test
    void enforcesContentRequiredAndMax10000CharsAfterStripping() {
        assertEquals("Hello", normalizer.normalizeContent("\u00A0 Hello \u2003"));
        String exactMax = "x".repeat(10_000);
        assertEquals(10_000, normalizer.normalizeContent("  " + exactMax + "  ").length());

        assertThrows(BadRequestException.class, () -> normalizer.normalizeContent(" \u00A0 "));
        assertThrows(BadRequestException.class, () -> normalizer.normalizeContent("x".repeat(10_001)));
    }
}
