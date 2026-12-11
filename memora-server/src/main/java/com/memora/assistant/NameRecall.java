package com.memora.assistant;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

/** Recognizes a request for an item's name, independently of the type of item. */
record NameRecall(String topic, String classifier, boolean listing) {
    private static final String HAN = "[\\p{IsHan}A-Za-z0-9 -]";
    private static final Pattern ZH = Pattern.compile(
            "^(?:请问|请帮我想想|你记得|还记得|想不起)?(?:(?:我(?:们)?)?(?:之前|以前|上次|先前)?(?:记下来|记下|记|提|存下|存|收藏|提到|说|保存|看|去|读)(?:过|了)?的)?"
            + "(?:(?:那|这|哪|一)(?<cl>[\\p{IsHan}]))?(?<noun>" + HAN + "{1,24}?)"
            + "(?:的?(?:名字|名称|店名|书名|片名)(?:是|叫)?(?:什么|啥)|叫(?:什么|啥)(?:名字|名儿|名)?)(?:来着|呢|啊|呀)?$");
    private static final Pattern SAVED_ITEMS = Pattern.compile(
            "^(?:which|what) ([a-z][a-z -]{0,45}?) (?:did i (?:save|write down|keep)|(?:is|are) in my notes)$"
            + "|^(?:我)?(?:之前|上次)?(?:记下|收藏|保存|记)(?:了|过)(?:哪些|哪几家)([\\p{IsHan}A-Za-z0-9 ]{1,24})$");
    private static final String SAVED = "(?: (?:that )?i (?:previously |once )?(?:saved|mentioned|visited|read|noted|wrote down))?";
    private static final Pattern EN = Pattern.compile(
            "^(?:what(?:'s| is| was) the name of (?:that|the|my) (.+?)" + SAVED
            + "|what (?:was|is) (?:that|the|my) (.+?)" + SAVED + " (?:called|named))(?: again)?$");
    private static final Map<String, Set<String>> FAMILIES = families();

    private static final Pattern NO_SUBJECT = Pattern.compile(
            "^(?:(?:我(?:之前|上次)?(?:记|存|说|提)(?:过|下)?的)?(?:那|这)[个家本部间张位款件辆]?叫(?:啥|什么)(?:名字)?(?:来着|呢)?"
            + "|what (?:is|was) (?:it|that|that one) (?:named|called)(?: again)?)[?？!！。.]?$",
            Pattern.CASE_INSENSITIVE);

    static boolean needsSubject(String input) {
        return NO_SUBJECT.matcher(input.strip()).matches();
    }

    static Optional<NameRecall> parse(String input) {
        String q = input.strip().toLowerCase(Locale.ROOT).replace('’','\'').replaceFirst("[?.!？。！]+$", "").strip();
        var saved = SAVED_ITEMS.matcher(q);
        if (saved.matches()) return Optional.of(new NameRecall(
                saved.group(1) == null ? saved.group(2) : saved.group(1), "", true));
        var zh = ZH.matcher(q);
        if (zh.matches()) return Optional.of(new NameRecall(zh.group("noun").strip(), Objects.toString(zh.group("cl"), ""), false));
        var en = EN.matcher(q);
        if (en.matches()) {
            String noun = en.group(1) == null ? en.group(2) : en.group(1);
            if (noun.matches("[a-z][a-z0-9 -]{0,45}")) return Optional.of(new NameRecall(noun, "", false));
        }
        return Optional.empty();
    }

    boolean needsSemanticScope() {
        // A literal match for a qualified category can omit differently worded matches
        // in the other language. Keep all compact candidates for the relevance check.
        return topic.contains(" ") || (topic.matches("[\\p{IsHan}]{3,}")
                && !FAMILIES.containsKey(classifier + topic) && !KeywordLookup.known(topic));
    }

    String categoryPattern() {
        var variants = FAMILIES.getOrDefault(classifier + topic, Set.of());
        String literal = KeywordLookup.pattern(topic);
        // A single character inside another word can denote an entirely different object.
        if (topic.matches("[\\p{IsHan}]"))
            literal = "(?:" + (classifier.isEmpty() ? "" : classifier + topic + "|")
                    + "(?<![㐀-鿿])" + topic + "(?![㐀-鿿]))";
        var patterns = new LinkedHashSet<String>();
        if (literal != null) patterns.add(literal);
        variants.stream().map(KeywordLookup::literal).forEach(patterns::add);
        return String.join("|", patterns);
    }

    private static Map<String, Set<String>> families() {
        var families = new HashMap<String, Set<String>>();
        try (var reader = new BufferedReader(new InputStreamReader(new GZIPInputStream(
                NameRecall.class.getResourceAsStream("/search/nouns.tsv.gz")), StandardCharsets.UTF_8))) {
            for (String row; (row = reader.readLine()) != null;) {
                String[] values = row.split("\t");
                var aliases = Arrays.asList(values).subList(3, values.length);
                families.computeIfAbsent(values[0] + values[1], k -> new TreeSet<>()).addAll(aliases);
                families.computeIfAbsent(values[1], k -> new TreeSet<>()).addAll(aliases);
                for (String root : values[2].split(",")) if (!root.isEmpty())
                    families.computeIfAbsent(root, k -> new TreeSet<>()).addAll(aliases);
            }
        } catch (IOException e) { throw new UncheckedIOException(e); }
        return families;
    }

    private static final String PROPER = "[A-Z][\\p{L}0-9'’-]*(?: [A-Z][\\p{L}0-9'’-]*){0,5}";
    private static final Pattern NAMING = Pattern.compile(
            "^(?:\\s*(?:的?(?:名字|名称)(?:是|叫)|叫作|叫做|名叫|叫|名为)|\\s+(?i:called|named))\\s*"
            + "(?:[《「“\"]([^》」”\"，。！？]{1,60})[》」”\"]|(" + PROPER + ")(?=$|[\\s,.;，。！？])|"
            + "([\\p{IsHan}]{2,12})(?=$|[，。！？,;]))");
    private static final Pattern IS_A = Pattern.compile("(" + PROPER + ")\\s+(?i:is|was)\\s+(?i:an?|the)\\s+(?:[\\p{L}-]+\\s+){0,3}$");

    static Optional<String> explicitName(NoteIndex.Hit hit, Pattern category) {
        var matcher = category.matcher(hit.excerpt());
        while (matcher.find()) {
            var after = NAMING.matcher(hit.excerpt().substring(matcher.end()));
            if (after.find()) {
                for (int i = 1; i <= after.groupCount(); i++) if (after.group(i) != null) return Optional.of(after.group(i));
            }
            var before = IS_A.matcher(hit.excerpt().substring(0, matcher.start()));
            if (before.find() && !before.group(1).matches("(?i:it|that|this|there|here|he|she|which|what)"))
                return Optional.of(before.group(1));
        }
        return Optional.empty();
    }
}
