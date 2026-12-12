package com.memora.assistant;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class GroupReaderTests {
    private final ChatModel chat = mock(ChatModel.class);
    private final NoteIndex index = mock(NoteIndex.class);
    private final ShortNoteReader reader = mock(ShortNoteReader.class);
    private final NotebookAssistant assistant = new NotebookAssistant(index, chat, reader, "local", null, true, true);
    private final String question = "What was delivered to the workshop?";
    private final List<NoteIndex.Hit> notes = List.of(
            new NoteIndex.Hit(508L, "Plan", "The workshop ordered a brush."),
            new NoteIndex.Hit(23L, "Receipt", "We received two saw horses at the workshop."),
            new NoteIndex.Hit(57L, "Dispatch", "The workshop sent out a parcel."),
            new NoteIndex.Hit(244L, "Receipt", "A tin of varnish arrived at the workshop."));

    @BeforeEach
    void setup() {
        when(index.readyForSearch("owner")).thenReturn(true);
        when(index.retrieve("owner", question)).thenReturn(notes);
        when(index.stillCurrent(eq("owner"), any())).thenReturn(true);
    }

    @Test
    void mapsOnlyUniqueLocalLettersAndRejectsPartialOrInventedAnswers() {
        var backend = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        for (String raw : List.of("[\"A\",\"A\"]", "[\"D\",\"Z\"]", "[\"B\",23]", "[\"244\"]",
                "[\"A\"", "[] []", "null", "{}", "true")) {
            when(chat.call(any(Prompt.class))).thenReturn(reply(raw));
            assertThat(backend.selectGroup(notes, question, ShortNoteReader.View.QUESTION)).isEmpty();
            when(chat.call(any(Prompt.class))).thenReturn(reply("{\"sources\":" + raw + "}"));
            assertThat(backend.selectGroup(notes, question, ShortNoteReader.View.PARTS)).isEmpty();
        }
        for (String raw : List.of("[]", "{}", "{\"sources\":[],\"extra\":42}", "{\"sources\":[]} []")) {
            when(chat.call(any(Prompt.class))).thenReturn(reply(raw));
            assertThat(backend.selectGroup(notes, question, ShortNoteReader.View.PARTS)).isEmpty();
        }
        when(chat.call(any(Prompt.class))).thenReturn(reply("{\"sources\":[]}"), reply("[\"D\",\"B\"]"));
        assertThat(backend.selectGroup(notes, question, ShortNoteReader.View.PARTS)).contains(Set.of());
        assertThat(backend.selectGroup(notes, question, ShortNoteReader.View.QUESTION)).contains(Set.of(23L, 244L));
    }

    @Test
    void agreedSourcesAreNotPublishedUntilRecheckedForOwnershipAndEdits() {
        when(reader.selectGroup(eq(notes), eq(question), any())).thenReturn(Optional.of(Set.of(23L, 244L)));
        when(index.stillCurrent("owner", notes.get(1))).thenReturn(false);
        var progress = mock(NotebookAssistant.Progress.class);
        var result = assistant.ask("owner", question, "en", progress);
        assertThat(result.findings()).singleElement().satisfies(f -> {
            assertThat(f.source().id()).isEqualTo(244L);
            assertThat(f.text()).isEqualTo(notes.getLast().excerpt()).isEqualTo(f.source().quote());
        });
        verify(reader, times(2)).selectGroup(anyList(), anyString(), any());
        verify(progress).reviewed(4);
        verify(progress, times(1)).finding(any());
        verify(reader, never()).supports(any(), anyString());
        verify(reader, never()).select(anyList(), anyString());
    }

    @Test
    void aChangedOrderMustConfirmTheSameIdsBeforeEndingAListDispute() {
        when(reader.selectGroup(notes, question, ShortNoteReader.View.PARTS)).thenReturn(Optional.of(Set.of(23L)));
        when(reader.selectGroup(notes, question, ShortNoteReader.View.QUESTION)).thenReturn(Optional.of(Set.of(23L, 244L)));
        when(reader.selectGroup(notes.reversed(), question, ShortNoteReader.View.NOTEBOOK))
                .thenReturn(Optional.of(Set.of(244L, 23L)));
        var result = assistant.ask("owner", question, "en");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(23L, 244L);
        verify(reader, never()).supports(any(), anyString());
    }

    @Test
    void aSingleDisputedSourceAlsoNeedsTwoVotes() {
        when(reader.selectGroup(notes, question, ShortNoteReader.View.PARTS)).thenReturn(Optional.of(Set.of()));
        when(reader.selectGroup(notes, question, ShortNoteReader.View.QUESTION)).thenReturn(Optional.of(Set.of(57L)));
        when(reader.selectGroup(notes.reversed(), question, ShortNoteReader.View.NOTEBOOK))
                .thenReturn(Optional.of(Set.of()));
        assertThat(assistant.ask("owner", question, "en").status()).isEqualTo("insufficient");
        verify(reader, times(3)).selectGroup(anyList(), anyString(), any());
        verify(reader, never()).supports(any(), anyString());
    }

    @Test
    void keepsComplementaryFactsAndRejectsSourcesSeenOnlyOnce() {
        when(reader.selectGroup(notes, question, ShortNoteReader.View.PARTS)).thenReturn(Optional.of(Set.of(23L, 57L)));
        when(reader.selectGroup(notes, question, ShortNoteReader.View.QUESTION)).thenReturn(Optional.of(Set.of(23L, 244L)));
        when(reader.selectGroup(notes.reversed(), question, ShortNoteReader.View.NOTEBOOK))
                .thenReturn(Optional.of(Set.of(244L, 508L)));
        var result = assistant.ask("owner", question, "en");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(23L, 244L);
        verify(reader, never()).supports(any(), anyString());
        verify(reader, never()).select(anyList(), anyString());
    }

    @Test
    void aMalformedThirdReadingStillChecksEveryCandidate() {
        when(reader.selectGroup(notes, question, ShortNoteReader.View.PARTS)).thenReturn(Optional.of(Set.of(23L)));
        when(reader.selectGroup(notes, question, ShortNoteReader.View.QUESTION)).thenReturn(Optional.of(Set.of(244L)));
        when(reader.selectGroup(notes.reversed(), question, ShortNoteReader.View.NOTEBOOK)).thenReturn(Optional.empty());
        when(reader.select(anyList(), eq(question))).thenReturn(List.of(notes.get(1)), List.of(notes.get(3)));
        when(reader.readGroup(notes, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(23L, 244L))));
        var result = assistant.ask("owner", question, "en");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(23L, 244L);
        verify(reader).select(notes.subList(0, 2), question);
        verify(reader).select(notes.subList(2, 4), question);
    }

    @Test
    void aBrokenSelectionFallsBackToAllPairs() {
        when(reader.selectGroup(eq(notes), eq(question), any())).thenReturn(Optional.empty());
        when(reader.select(anyList(), eq(question))).thenReturn(List.of(notes.get(1)), List.of(notes.get(3)));
        when(reader.readGroup(notes, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(23L, 244L))));
        var result = assistant.ask("owner", question, "en");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(23L, 244L);
        verify(reader, times(2)).select(anyList(), anyString());
    }

    @Test
    void noTruncationOutsideTheSharedContextBudget() {
        var many = IntStream.range(0, 12).mapToObj(i -> new NoteIndex.Hit(i, "Receipt", "Delivery " + i)).toList();
        when(index.retrieve("owner", question)).thenReturn(many);
        when(reader.select(anyList(), eq(question))).thenAnswer(call -> call.getArgument(0));
        when(reader.supports(any(), eq(question))).thenReturn(ShortNoteReader.Support.YES);
        assertThat(assistant.ask("owner", question, "en").findings()).hasSize(12);
        verify(reader, never()).selectGroup(anyList(), anyString(), any());
    }

    @Test
    void bothReadingsSeeTheSubjectOfAnOtherwiseIdenticalLine() {
        var backend = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        var pair = List.of(new NoteIndex.Hit(8L, "Studio", "At noon"),
                new NoteIndex.Hit(17L, "Gallery", "At noon"));
        var prompts = org.mockito.ArgumentCaptor.forClass(Prompt.class);
        when(chat.call(any(Prompt.class))).thenReturn(reply("{\"sources\":[]}"), reply("[\"B\"]"));
        String query = "When does the gallery open?";
        backend.selectGroup(pair, query, ShortNoteReader.View.PARTS);
        assertThat(backend.selectGroup(pair, query, ShortNoteReader.View.QUESTION)).contains(Set.of(17L));
        verify(chat, times(2)).call(prompts.capture());
        assertThat(prompts.getAllValues().getFirst().getUserMessage().getText())
                .contains("A. Studio: At noon", "B. Gallery: At noon");
        assertThat(prompts.getValue().getUserMessage().getText())
                .contains("A. Studio: At noon", "B. Gallery: At noon");
    }

    @Test
    void oneOrTwoEntriesStillRequireBothReadings() {
        for (int size : List.of(1, 2)) {
            var hits = notes.subList(0, size);
            when(index.retrieve("owner", question)).thenReturn(hits);
            when(reader.selectGroup(eq(hits), eq(question), any())).thenReturn(Optional.of(Set.of()));
            assertThat(assistant.ask("owner", question, "en").status()).isEqualTo("insufficient");
            verify(reader).selectGroup(hits, question, ShortNoteReader.View.PARTS);
            verify(reader).selectGroup(hits, question, ShortNoteReader.View.QUESTION);
        }
        verify(reader, never()).select(anyList(), anyString());
    }

    @Test
    void budgetIncludesMultibyteHeadingsAndNeverDropsTheLastCandidate() {
        var hits = IntStream.range(0, 8).mapToObj(i ->
                new NoteIndex.Hit(i, "集合".repeat(55), "Package " + i)).toList();
        when(index.retrieve("owner", question)).thenReturn(hits);
        when(reader.select(anyList(), eq(question))).thenReturn(List.of(), List.of(), List.of(), List.of(hits.getLast()));
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(7L))));
        assertThat(assistant.ask("owner", question, "en").findings()).extracting(f -> f.source().id())
                .containsExactly(7L);
        verify(reader, never()).selectGroup(anyList(), anyString(), any());
        verify(reader, times(4)).select(anyList(), eq(question));
    }

    private static ChatResponse reply(String value) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(value))));
    }
}
