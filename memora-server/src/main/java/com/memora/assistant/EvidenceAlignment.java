package com.memora.assistant;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** Source-local, literal clues for checking a second reading. Never publish the draft. */
final class EvidenceAlignment {
    private static final Pattern RUN = Pattern.compile("\\p{IsHan}+|\\p{IsLatin}{4,}|\\p{N}+(?:[.,]\\p{N}+)*");

    private EvidenceAlignment() {}

    // Use complete words and numbers or overlapping Han fragments. A phrase shared
    // by different notes cannot establish which of those notes supplied a value.
    static Set<Long> backed(List<NoteIndex.Hit> hits, String question, String draft, int hanLength) {
        var clues = terms(draft, hanLength);
        clues.removeAll(terms(question, hanLength));
        var owners = new HashMap<String, Long>();
        for (var hit : hits) {
            for (var term : terms(hit.excerpt(), hanLength)) {
                if (clues.contains(term)) owners.merge(term, hit.id(), (old, next) -> -1L);
            }
        }
        var result = new HashSet<>(owners.values());
        result.remove(-1L);
        return result;
    }

    private static Set<String> terms(String text, int hanLength) {
        var result = new HashSet<String>();
        var matcher = RUN.matcher(text.toLowerCase(Locale.ROOT));
        while (matcher.find()) {
            String word = matcher.group();
            if (Character.UnicodeScript.of(word.codePointAt(0)) == Character.UnicodeScript.HAN) {
                int[] chars = word.codePoints().toArray();
                for (int i = 0; i + hanLength <= chars.length; i++) result.add(new String(chars, i, hanLength));
            } else {
                result.add(word);
            }
        }
        return result;
    }
}
