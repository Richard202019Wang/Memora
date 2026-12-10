package com.memora.memory;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class OcrTranscriptTests {
    private static String word(int line, double confidence, String text) {
        return "5\t1\t1\t1\t" + line + "\t1\t0\t0\t10\t10\t" + confidence + "\t" + text + "\n";
    }

    @Test void discardsScatteredFragmentsOnAnUnletteredPhoto() {
        StringBuilder rows = new StringBuilder(word(1, 94.1, "4"));
        for (int i = 2; i <= 15; i++) rows.append(word(i, 83, "vy"));
        assertEquals("", OcrTranscript.fromTsv(rows.toString()));
    }

    @Test void retainsReadableMixedTextAndShortLabels() {
        String rows = word(1, 92, "枫叶") + word(1, 96, "餐厅") + word(2, 97, "B2")
                + word(3, 95, "Meet") + word(3, 93, "here") + word(4, 40, "xyz");
        assertEquals("枫叶餐厅\nB2\nMeet here", OcrTranscript.fromTsv(rows));
    }
}
