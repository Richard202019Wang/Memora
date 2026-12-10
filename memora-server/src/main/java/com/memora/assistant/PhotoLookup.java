package com.memora.assistant;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

class PhotoLookup {
    private static final List<Pattern> LOOKUPS = List.of(
            Pattern.compile("^(?:请)?(?:帮我)?(?:找一下|找找|找到|找|打开|看看)?(?:我存的|我保存的)?(?:那张|这张|一张|那些|我的)?([\\p{IsHan}a-z0-9 ]{1,60}?)(?:的)?(?:照片|图片|相片)(?:在哪儿|在哪里|在哪|呢)?$"),
            Pattern.compile("^(?:where (?:is|are)|where's|find|show me|open) (?:my |the |that |a )?(?:photos?|pictures?|images?) of (?:my |the |a |an )?([a-z0-9][a-z0-9 -]{0,59})$"),
            Pattern.compile("^(?:where (?:is|are)|where's|find|show me|open) (?:my |the |that |a )?([a-z0-9][a-z0-9 -]{0,59}?) (?:photos?|pictures?|images?)$"));

    static Optional<String> subject(String question) {
        String query = question.strip().toLowerCase(Locale.ROOT).replaceFirst("[?？!！。.]$", "").strip();
        for (var pattern : LOOKUPS) {
            var match = pattern.matcher(query);
            if (match.matches() && !match.group(1).isBlank()) return Optional.of(match.group(1).strip());
        }
        return Optional.empty();
    }
}
