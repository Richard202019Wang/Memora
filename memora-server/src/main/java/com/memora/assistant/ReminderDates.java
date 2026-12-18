package com.memora.assistant;

import java.time.*;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Only explicit, unambiguous local dates can enter the model's list of choices. */
final class ReminderDates {
    record Candidate(Instant event, Instant due, String evidence) {}
    private static final Pattern DATE = Pattern.compile("""
            (?<![0-9./-])(?:
            (?<year>20\\d\\d)[年/-](?<month>\\d{1,2})[月/-](?<day>\\d{1,2})[日号]?|
            (?<name>Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+
            (?<englishDay>\\d{1,2})(?:st|nd|rd|th)?,?\\s+(?<englishYear>20\\d\\d)
            )(?!\\d)(?:(?:[ ,，T]*)(?:at\\s+)?(?<period>上午|下午|晚上|早上|中午)?
            (?<hour>\\d{1,2})(?:[:：](?<minute>\\d{2})|点(?:(?<mins>\\d{1,2})分?)?|(?=\\s*[ap]m))
            (?:\\s*(?<ampm>[ap]m))?)?
            """.replace("\n",""), Pattern.CASE_INSENSITIVE);
    private static final Pattern UNSUPPORTED = Pattern.compile(
            "^(?:\\d|[+-]\\d\\d:?\\d\\d|Z\\b|\\s*(?:UTC|GMT|[ECMP][SD]T)\\b|[ ,，T]*(?:at\\s+)?\\d{1,2}[:：点])",
            Pattern.CASE_INSENSITIVE);
    private static final List<String> MONTHS = List.of("jan","feb","mar","apr","may","jun",
            "jul","aug","sep","oct","nov","dec");

    static List<Candidate> find(String source, Clock clock) {
        var unique = new LinkedHashMap<Instant,Candidate>();
        Matcher match = DATE.matcher(source);
        while (match.find() && unique.size() < 8) {
            if (match.group().length() > 100 || UNSUPPORTED.matcher(source.substring(match.end())).find()) continue;
            try {
                var date = match.group("year") != null
                        ? LocalDate.of(number(match,"year"), number(match,"month"), number(match,"day"))
                        : LocalDate.of(number(match,"englishYear"),
                                1 + MONTHS.indexOf(match.group("name").toLowerCase(Locale.ROOT)), number(match,"englishDay"));
                boolean timed = match.group("hour") != null;
                int hour = timed ? number(match,"hour") : 9;
                int minute = match.group("minute") != null ? number(match,"minute")
                        : match.group("mins") != null ? number(match,"mins") : 0;
                String period = match.group("period") != null ? match.group("period") : match.group("ampm");
                if (period != null) {
                    if (hour < 1 || hour > 12) continue;
                    hour = hour % 12 + (List.of("下午","晚上","中午","pm").contains(period.toLowerCase(Locale.ROOT)) ? 12 : 0);
                }
                var local = date.atTime(hour,minute);
                var offsets = clock.getZone().getRules().getValidOffsets(local);
                if (offsets.size() != 1) continue;
                var event = local.toInstant(offsets.getFirst());
                if (!event.isAfter(clock.instant())) continue;
                Instant advance = event.minusSeconds(1800);
                var due = timed && advance.isAfter(clock.instant()) ? advance : event;
                unique.putIfAbsent(event, new Candidate(event,due,match.group()));
            } catch (DateTimeException ignored) {
                // Invalid calendar dates and clock values never become reminders.
            }
        }
        return List.copyOf(unique.values());
    }

    private static int number(Matcher match, String field) {
        return Integer.parseInt(match.group(field));
    }
}
