package com.memora.assistant;

import java.util.Locale;
import java.util.regex.Pattern;

/** Optional clarification copy for the web response, after evidence selection. */
final class NameRecall {
    private static final String HAN = "[\\p{IsHan}A-Za-z0-9 -]";
    private static final Pattern ZH = Pattern.compile(
            "^(?:请问|请帮我想想|你记得|还记得|想不起)?(?:(?:我(?:们)?)?(?:之前|以前|上次|先前)?(?:记下来|记下|记|提|存下|存|收藏|提到|说|保存|看|去|读)(?:过|了)?的)?"
            + "(?:(?:那|这|哪|一)(?<cl>[\\p{IsHan}]))?(?<noun>" + HAN + "{1,24}?)"
            + "(?:的?(?:名字|名称|店名|书名|片名)(?:是|叫)?(?:什么|啥)|叫(?:什么|啥)(?:名字|名儿|名)?)(?:来着|呢|啊|呀)?$");
    private static final String SAVED = "(?: (?:that )?i (?:previously |once )?(?:saved|mentioned|visited|read|noted|wrote down))?";
    private static final Pattern EN = Pattern.compile(
            "^(?:what(?:'s| is| was) the name of (?:that|the|my) (.+?)" + SAVED
            + "|what (?:was|is) (?:that|the|my) (.+?)" + SAVED + " (?:called|named))(?: again)?$");
    private static final Pattern NO_SUBJECT = Pattern.compile(
            "^(?:(?:我(?:之前|上次)?(?:记|存|说|提)(?:过|下)?的)?(?:那|这)[个家本部间张位款件辆]?叫(?:啥|什么)(?:名字)?(?:来着|呢)?"
            + "|what (?:is|was) (?:it|that|that one) (?:named|called)(?: again)?)[?？!！。.]?$",
            Pattern.CASE_INSENSITIVE);

    static boolean needsSubject(String input) {
        return NO_SUBJECT.matcher(input.strip()).matches();
    }

    static boolean asksForOneName(String input) {
        String q = input.strip().toLowerCase(Locale.ROOT).replace('’','\'').replaceFirst("[?.!？。！]+$", "").strip();
        return ZH.matcher(q).matches() || EN.matcher(q).matches();
    }
}
