package com.memora.media;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class MediaExtractorTests {
    private final ObjectMapper json = new ObjectMapper();
    private final MediaExtractor extractor = new MediaExtractor("target/no-media-installed");

    @Test
    void blankPagesDoNotShiftBilingualCitations() {
        var pages = MediaExtractor.pages(json.readTree("""
                {"pages":["First page","  ","第三页","", "end"]}
                """));
        assertEquals(List.of(1,3,5), pages.segments().stream().map(MediaExtractor.Segment::position).toList());
        assertEquals("First page\n\n第三页\n\nend", pages.text());
    }

    @Test
    void malformedOrEmptyPagesCannotBecomeCitations() {
        for (var raw : List.of("{}", "{\"pages\": [\"  \", \"\"]}", "{\"pages\":[{}]}")) {
            assertThrows(ResponseStatusException.class, () -> MediaExtractor.pages(json.readTree(raw)));
        }
        var pages = json.createObjectNode();
        var array = pages.putArray("pages");
        IntStream.rangeClosed(1, 100).forEach(i -> array.add(Integer.toString(i)));
        assertEquals(100, MediaExtractor.pages(pages).segments().getLast().position());
        array.add("101");
        assertThrows(ResponseStatusException.class, () -> MediaExtractor.pages(pages));
    }

    @Test
    void audioUsesWhisperMillisecondsAndRejectsOutOfRangeOrUnorderedMarkers() {
        var raw = json.readTree("""
                {"transcription":[{"offsets":{"from":0},"text":"First point."},
                                  {"offsets":{"from":42560},"text":"第二点。"}]}
                """);
        var transcript = MediaExtractor.transcript(raw, 85_000);
        assertEquals(new MediaExtractor.Segment(42560, "第二点。"), transcript.segments().get(1));
        assertThrows(ResponseStatusException.class, () -> MediaExtractor.transcript(raw, 40_000));
        var reversed = json.readTree("""
                {"transcription":[{"offsets":{"from":2000},"text":"late"},
                                  {"offsets":{"from":1000},"text":"early"}]}
                """);
        assertThrows(ResponseStatusException.class, () -> MediaExtractor.transcript(reversed, 85_000));
        assertThrows(ResponseStatusException.class, () -> MediaExtractor.transcript(json.readTree("{}"), 100));
    }

    @Test
    void signaturesAreCheckedBeforeToolLaunchAndNeverTrustFilename() {
        assertEquals("audio/wav", extractor.audioType(bytes("RIFF....WAVE")));
        assertEquals("audio/mp4", extractor.audioType(bytes("....ftypisom")));
        assertEquals("audio/mp4", extractor.audioType(bytes("....ftypM4A ")));
        assertEquals("audio/webm", extractor.audioType(bytes("\u001aE\u00df\u00a3....webm")));
        assertEquals("audio/mpeg", extractor.audioType(bytes("ID3.........")));
        assertEquals("audio/ogg", extractor.audioType(bytes("OggS........")));
        assertThrows(ResponseStatusException.class, () -> extractor.audioType(bytes("....ftypavif")));
        assertThrows(ResponseStatusException.class, () -> extractor.audioType(bytes("<html>this is not audio</html>")));
        assertThrows(ResponseStatusException.class, () -> extractor.validatePdf(bytes("not PDF")));
        assertEquals(413, assertThrows(ResponseStatusException.class,
                () -> extractor.validatePdf(new byte[MediaExtractor.MAX_FILE + 1])).getStatusCode().value());
    }

    @Test
    void summaryIsAnExtractiveLeadAndNeverSplitsAnEmoji() {
        var article = new MediaExtractor.Extraction("Route", List.of(new MediaExtractor.Segment(1, "Route"),
                new MediaExtractor.Segment(2, "A".repeat(278) + "🚆" + "B".repeat(5))));
        assertEquals("A".repeat(278) + "🚆…", article.summary());
    }

    private static byte[] bytes(String s) {
        return s.getBytes(StandardCharsets.ISO_8859_1);
    }
}
