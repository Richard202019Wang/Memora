package com.memora.memory;

import java.util.ArrayList;
import java.util.List;

final class OcrTranscript {
    record Word(String text, double confidence) {}

    static String fromTsv(String tsv) {
        var lines = new ArrayList<String>();
        var words = new ArrayList<Word>();
        String previous = "";
        int candidates = 0;
        for (String row : tsv.lines().toList()) {
            var fields = row.split("\\t", 12);
            if (fields.length != 12 || !fields[0].equals("5")) continue;
            String line = String.join("/", fields[1], fields[2], fields[3], fields[4]);
            if (!line.equals(previous)) {
                appendLine(lines, words);
                words.clear();
                previous = line;
                candidates++;
            }
            if (!fields[11].isBlank()) words.add(new Word(fields[11].strip(), Double.parseDouble(fields[10])));
        }
        appendLine(lines, words);
        if (candidates >= 8 && lines.size() == 1 && lines.getFirst().codePointCount(0, lines.getFirst().length()) <= 2) return "";
        return String.join("\n", lines);
    }

    private static void appendLine(List<String> lines, List<Word> words) {
        if (words.isEmpty()) return;
        String line = String.join(" ", words.stream().map(Word::text).toList())
                .replaceAll("(?<=\\p{IsHan}) +(?=\\p{IsHan})", "");
        String compact = line.replace(" ", "");
        long letters = line.codePoints().filter(Character::isLetterOrDigit).count();
        double confidence = words.stream().mapToDouble(Word::confidence).average().orElse(0);
        // Scene textures often produce isolated symbols and short, low-confidence fragments.
        if (letters >= 1 && confidence >= (letters <= 2 ? 94 : 80)
                && letters * 2 >= compact.codePointCount(0, compact.length())) {
            lines.add(line);
        }
    }
}
