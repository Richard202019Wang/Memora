package com.memora.assistant;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.model.ChatModel;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class OmissionReviewTests {
    private final NoteIndex index = mock(NoteIndex.class);
    private final ShortNoteReader reader = mock(ShortNoteReader.class);
    private final NotebookAssistant assistant = new NotebookAssistant(index, mock(ChatModel.class), reader,
            "local", null, true, true);
    private final String q = "When is the appointment?";
    private final NoteIndex.Hit note = new NoteIndex.Hit(4, "Office", "Meet at noon.");
    private final List<NoteIndex.Hit> rest = List.of(note);

    OmissionReviewTests() {
        when(index.readyForSearch("me")).thenReturn(true);
        when(index.lastNoteId("me")).thenReturn(12L);
        when(index.scanPage("me", 12, 0, -1)).thenReturn(List.of(new NoteIndex.Passage(0,note)));
        when(reader.selectGroup(rest,q,ShortNoteReader.View.PARTS)).thenReturn(Optional.of(Set.of(4L)));
        when(reader.selectGroup(rest,q,ShortNoteReader.View.QUESTION)).thenReturn(Optional.of(Set.of(4L)));
        when(index.stillCurrent("me", note)).thenReturn(true);
    }

    @Test void reviewRequiresTwoVotesAndFreshEvidenceWithoutCachingOmittedCandidates() {
        assertThat(assistant.ask("me",q,"en").findings()).extracting(f -> f.source().id()).containsExactly(4L);
        when(reader.selectGroup(rest,q,ShortNoteReader.View.QUESTION)).thenReturn(Optional.of(Set.of()));
        assertThat(assistant.ask("me",q,"en").findings()).isEmpty();
        when(reader.selectGroup(rest,q,ShortNoteReader.View.QUESTION)).thenReturn(Optional.of(Set.of(4L)));
        when(index.stillCurrent("me",note)).thenReturn(false);
        assertThat(assistant.ask("me",q,"en").findings()).isEmpty();
    }

    @Test void budgetDoesNotSilentlyStartAnUnboundedScan() {
        var large = LongStream.range(1, 12).mapToObj(i ->
                new NoteIndex.Passage(0,new NoteIndex.Hit(i,"entry","sample"))).toList();
        when(index.scanPage("me",12,0,-1)).thenReturn(large);
        assertThat(assistant.ask("me",q,"en").findings()).isEmpty();
        verify(reader,never()).selectGroup(anyList(),anyString(),any());
    }
}
