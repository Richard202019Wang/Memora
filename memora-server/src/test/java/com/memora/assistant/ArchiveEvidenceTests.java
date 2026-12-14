package com.memora.assistant;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.model.ChatModel;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class ArchiveEvidenceTests {
    private final NoteIndex index = mock(NoteIndex.class);
    private final ShortNoteReader reader = mock(ShortNoteReader.class);
    private final NotebookAssistant assistant = new NotebookAssistant(index, mock(ChatModel.class),
            reader, "local", null, true, true);
    private static final String QUESTION = "Which parts are needed?";

    private NoteIndex.Hit part(long file, int segment, String text) {
        var origin = new NoteIndex.Origin(file, "pdf", segment, segment + 1, "Manual.pdf");
        return new NoteIndex.Hit(511, "Manual", text, .67, List.of(), false, false, origin);
    }

    @Test void jointReadingKeepsSourcePositionsOnBothSearchPaths() {
        var a = part(72,0,"Use the blue connector.");
        var b = part(72,1,"Bring a red connector too.");
        var c = part(89,0,"A green spacer is also required.");
        var hits = List.of(a,b,c);
        when(index.readyForSearch("user")).thenReturn(true);
        when(index.retrieve("user",QUESTION)).thenReturn(List.of(a,c));
        when(index.relatedSegments("user",511)).thenReturn(hits);
        when(index.stillCurrent(eq("user"),any())).thenReturn(true);
        when(index.lastNoteId("user")).thenReturn(511L);
        when(index.scanPage("user",511,0,-1)).thenReturn(List.of(
                new NoteIndex.Passage(0,a),new NoteIndex.Passage(1,b),new NoteIndex.Passage(2,c)));
        when(reader.selectGroup(anyList(),eq(QUESTION),any())).thenReturn(Optional.of(Set.of(1L,2L,3L)));
        for (boolean full : List.of(false,true)) {
            var result = assistant.ask("user",QUESTION,"en",null,full);
            assertThat(result.findings()).extracting(f -> f.source().origin())
                    .containsExactly(a.origin(),b.origin(),c.origin());
            assertThat(result.findings()).allSatisfy(f -> assertThat(f.source().id()).isEqualTo(511));
        }
        when(index.stillCurrent(eq("user"),argThat(h -> h != null && b.origin().equals(h.origin())))).thenReturn(false);
        assertThat(assistant.ask("user",QUESTION,"en").findings()).extracting(f -> f.source().origin())
                .containsExactly(a.origin(),c.origin());
    }
}
