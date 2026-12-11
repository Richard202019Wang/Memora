package com.memora.assistant;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

final class KeywordLookup {
    private static final Pattern QUESTION = Pattern.compile(
            "^(what|when|where|which|who|how|why|is|are|do|does|did|can|compare|summari[sz]e|explain|list the differences)\\b"
            + "|为什么|怎么|如何|比较|总结|区别|什么时候|几号|哪天|多少|是否|谁|有哪些|是什么|在哪|哪一个|哪个");
    private static final Map<String, List<String>> GLOSSES = load();

    static String pattern(String question) {
        String term = question.toLowerCase(Locale.ROOT).strip().replaceFirst("[?？。!]$", "").strip()
                .replaceFirst("^(?:what|which) (.+) did i (?:save|store|keep)$", "$1")
                .replaceFirst("^(?:我)?(?:之前)?(?:存过|收藏了|保存了)(?:哪些|什么)", "")
                .replaceFirst("^(?:(?:please )?(?:find|search for|look up|show me|open) (?:my |the )?|(?:请)?(?:帮我)?(?:搜一下|查一下|找一下|找找|搜索|查找|找一找|帮我找))", "")
                .strip();
        if (term.isEmpty() || term.length() > 48 || term.split("\\s+").length > 5
                || QUESTION.matcher(term).find() || !term.matches("[\\p{L}\\p{N} #+._'-]+")) return null;
        var variants = new LinkedHashSet<String>();
        variants.add(term);
        var glosses = GLOSSES.get(term);
        if (glosses == null && term.endsWith("s")) {
            String singular = term.substring(0, term.length()-1);
            glosses = GLOSSES.get(singular);
            if (glosses != null) variants.add(singular);
        }
        if (glosses != null && glosses.size() <= 10) variants.addAll(glosses);
        return variants.stream().map(KeywordLookup::literal).collect(java.util.stream.Collectors.joining("|"));
    }

    static String literal(String term) {
        String safe = term.replace("+", "\\+").replace(".", "\\.");
        if (!term.matches("[a-z0-9 #+._'-]+")) return safe;
        return "(?<![a-z0-9])" + safe + (term.matches(".*[a-rt-z]") ? "s?" : "") + "(?![a-z0-9])";
    }

    static boolean known(String term) { return GLOSSES.containsKey(term); }

    static void initialize() { /* Load the offline dictionary during application startup. */ }

    private static Map<String, List<String>> load() {
        Map<String, List<String>> words = new HashMap<>();
        try (var reader = new BufferedReader(new InputStreamReader(new GZIPInputStream(
                KeywordLookup.class.getResourceAsStream("/search/terms.tsv.gz")), StandardCharsets.UTF_8))) {
            for (String line; (line = reader.readLine()) != null;) {
                var pair = line.split("\\t");
                words.computeIfAbsent(pair[0], key -> new ArrayList<>()).add(pair[1]);
                words.computeIfAbsent(pair[1], key -> new ArrayList<>()).add(pair[0]);
            }
        } catch (IOException e) { throw new UncheckedIOException(e); }
        return words;
    }
}
