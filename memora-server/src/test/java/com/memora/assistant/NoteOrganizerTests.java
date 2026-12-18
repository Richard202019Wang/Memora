package com.memora.assistant;

import java.io.IOException;
import java.time.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static com.memora.assistant.NoteOrganizer.*;

class NoteOrganizerTests {
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2030-02-15T12:30:00Z"),ZoneId.of("America/Toronto"));

    @Test
    void examplesNeedAgreementOrOneNearDuplicate() {
        assertNull(vote(List.of()));
        assertNull(vote(List.of(new Neighbor("plan",0.86))));
        assertNull(vote(List.of(new Neighbor("idea",0.86),new Neighbor("plan",0.85))));
        assertEquals("custom:文献",vote(List.of(new Neighbor("custom:文献",0.91),
                new Neighbor("custom:文献",0.83),new Neighbor("order",0.68))));
        assertEquals("order",vote(List.of(new Neighbor("order",0.98))));
    }

    @Test
    void validatesCalendarAndLocalTimeIncludingDst() {
        assertTrue(ReminderDates.find("2031-02-29, 2031-04-31, 2020-03-01, 2032-10-10 27:60",CLOCK).isEmpty());
        assertTrue(ReminderDates.find("2031-03-09 02:30 and 2031-11-02 01:30",CLOCK).isEmpty());
        assertTrue(ReminderDates.find("2031-04-22T14:00Z. May 4, 2031 5 pm UTC",CLOCK).isEmpty());
        assertEquals(Instant.parse("2030-02-15T12:45:00Z"),
                ReminderDates.find("2030-02-15 07:45",CLOCK).getFirst().due());
    }

    @Test
    void absoluteDatesUseOriginalEvidenceAndDistinctTimes() {
        var dates = ReminderDates.find("2031年4月22日下午3点，April 22, 2031 at 3:00 pm. 2031/04/23",CLOCK);
        assertEquals(2,dates.size());
        assertEquals("2031年4月22日下午3点",dates.getFirst().evidence());
        assertEquals(Instant.parse("2031-04-22T18:30:00Z"),dates.getFirst().due());
        assertEquals(Instant.parse("2031-04-23T13:00:00Z"),dates.getLast().due());
    }

    @Test
    void canOnlySelectExistingDateIdsAndAllowedTypes() throws Exception {
        var json = new ObjectMapper();
        var dates = ReminderDates.find("2031年5月1日 12:00",CLOCK);
        var decision = decode("""
                {"purpose":"plan","date1":"active","date2":"active","newDate":"2031-06-16"}
                """,dates,"custom:队会",json);
        assertEquals("custom:队会", decision.purpose());
        assertEquals(dates,decision.reminders());
        assertThrows(IOException.class,()->decode("""
                {"purpose":"plan","date2":"active"}
                """,dates,null,json));
        assertThrows(IOException.class,()->decode("""
                {"purpose":"custom:invented","date1":"active"}
                """,dates,null,json));
    }
}
