package com.memora.assistant;

import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class RankedEvidenceTests {
    private static NoteIndex.Hit entry(long id) {
        return new NoteIndex.Hit(id, "Inventory", "Shelf " + id + " holds blue ink and spare nibs.", .53);
    }

    @Test
    void rankingIsStableAndKeepsLowScoresAndRepeatedText() {
        var hits = List.of(entry(1), entry(2), entry(3));
        assertThat(LocalReranker.order(hits, List.of(-100.0, 2.0, 2.0)))
                .containsExactly(entry(2), entry(3), entry(1));
        var disabled = new LocalReranker(new ObjectMapper(), ".", ".", false);
        disabled.start();
        assertThat(disabled.rank("Which supplies?", hits)).isEqualTo(hits);
    }

    @Test
    void verifiesAllBatchesBeforePublishingAndChecksOwnership() {
        var hits = IntStream.rangeClosed(1, 11).mapToObj(RankedEvidenceTests::entry).toList();
        var index = mock(NoteIndex.class);
        var reader = mock(ShortNoteReader.class);
        var ranker = mock(LocalReranker.class);
        var progress = mock(NotebookAssistant.Progress.class);
        var assistant = new NotebookAssistant(index, mock(ChatModel.class), reader, "local", ranker, true);
        var question = "What supplies are stored on each shelf?";
        when(index.readyForSearch("owner")).thenReturn(true);
        when(index.retrieve("owner", question)).thenReturn(hits);
        when(ranker.rank(question, hits)).thenReturn(hits.reversed());
        when(reader.select(anyList(), eq(question))).thenAnswer(call -> {
            List<NoteIndex.Hit> pair = call.getArgument(0);
            return pair.stream().filter(hit -> hit.id() != 11).toList();
        });
        when(reader.supports(any(), eq(question))).thenReturn(ShortNoteReader.Support.YES);
        when(reader.supports(eq(entry(11)), eq(question))).thenReturn(ShortNoteReader.Support.NO);
        when(index.stillCurrent(eq("owner"), any())).thenReturn(true);
        when(index.stillCurrent("owner", entry(10))).thenReturn(false);

        var answer = assistant.ask("owner", question, "en", progress);
        assertThat(answer.findings()).extracting(f -> f.source().id()).containsExactly(9L, 8L, 7L, 6L, 5L, 4L, 3L, 2L, 1L);
        assertThat(answer.findings()).allMatch(f -> f.text().equals(f.source().quote()));
        verify(reader, times(10)).supports(any(), eq(question));
        verify(reader, never()).supports(entry(11), question);
        verify(reader).contributions(List.of(entry(10), entry(11)), question);
        verify(reader, never()).readGroup(anyList(), anyString());
        verify(reader, never()).scope(anyList(), anyString());
        verify(progress, times(9)).finding(any());
        verify(progress, never()).passage(any());
        verify(progress, never()).draft(any());
    }

    @Test
    void anIndependentWitnessMustBeVerbatimAndWellFormed() {
        var chat = mock(ChatModel.class);
        var reader = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(reply("\"green ink\""),
                reply("\"blue ink\""), reply("\"blue"));
        assertThat(reader.witness(entry(1), "What color?")).isFalse();
        assertThat(reader.witness(entry(2), "What color?")).isTrue();
        assertThat(reader.witness(entry(3), "What color?")).isFalse();
    }

    @Test
    void aQuoteFromAnotherPositionIsNotEvidence() {
        var chat = mock(ChatModel.class);
        var reader = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(reply("{\"A\":\"Shelf 2\",\"B\":\"Shelf 2\"}"));
        assertThat(reader.contributions(List.of(entry(1), entry(2)), "Which shelves?"))
                .containsExactly(2L);
    }

    @Test
    void oneConfirmedAnswerTriggersReviewAcrossBatchesEvenWhenTheLastScoreIsLow() {
        var hits = List.of(entry(1), entry(2), entry(3));
        var index = mock(NoteIndex.class);
        var reader = mock(ShortNoteReader.class);
        var ranker = mock(LocalReranker.class);
        var question = "What did I leave on the first and last shelves?";
        when(index.readyForSearch("owner")).thenReturn(true);
        when(index.retrieve("owner", question)).thenReturn(hits);
        when(index.stillCurrent(eq("owner"), any())).thenReturn(true);
        when(ranker.rank(question, hits)).thenReturn(LocalReranker.order(hits, List.of(5.0, 4.0, -100.0)));
        when(reader.select(hits.subList(0, 2), question)).thenReturn(List.of(entry(1)));
        when(reader.supports(entry(1), question)).thenReturn(ShortNoteReader.Support.YES);
        when(reader.supports(entry(2), question)).thenReturn(ShortNoteReader.Support.NO);
        when(reader.supports(entry(3), question)).thenReturn(ShortNoteReader.Support.YES);
        when(reader.contributions(List.of(entry(1), entry(2)), question)).thenReturn(Set.of(1L));
        when(reader.contributions(List.of(entry(1), entry(3)), question)).thenReturn(Set.of(1L, 3L));
        var assistant = new NotebookAssistant(index, mock(ChatModel.class), reader, "local", ranker, true);

        var response = assistant.ask("owner", question, "en");
        assertThat(response.findings()).extracting(f -> f.source().id()).containsExactly(1L, 3L);
        verify(reader, never()).witness(entry(2), question);
    }

    @Test
    void matchingOneUnrelatedPhraseCannotOverrideTwoNegativeReadings() {
        var hits = List.of(entry(1), entry(2));
        var index = mock(NoteIndex.class);
        var reader = mock(ShortNoteReader.class);
        var question = "Who manufactured these supplies?";
        when(index.readyForSearch("owner")).thenReturn(true);
        when(index.retrieve("owner", question)).thenReturn(hits);
        when(index.stillCurrent(eq("owner"), any())).thenReturn(true);
        when(reader.select(hits, question)).thenReturn(List.of());
        when(reader.supports(any(), eq(question))).thenReturn(ShortNoteReader.Support.NO);
        when(reader.contributions(hits, question)).thenReturn(Set.of(2L));
        var ranker = new LocalReranker(new ObjectMapper(), ".", ".", false);
        var assistant = new NotebookAssistant(index, mock(ChatModel.class), reader, "local", ranker, true);

        assertThat(assistant.ask("owner", question, "en").findings()).isEmpty();
        verify(reader).contributions(hits, question);
        verify(reader, never()).witness(any(), any());
    }

    @Test
    void incompleteOrUnexpectedEvidenceFieldsFailClosed() {
        var chat = mock(ChatModel.class);
        var reader = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        var hits = List.of(entry(1), entry(2));
        when(chat.call(any(Prompt.class))).thenReturn(reply("{\"A\":\"Shelf 1\"}"),
                reply("{\"A\":\"Shelf 1\",\"B\":\"Shelf 2\",\"C\":\"other\"}"),
                reply("{\"A\":\"Shelf 1\",\"B\":"));
        for (int i = 0; i < 3; i++) assertThat(reader.contributions(hits, "Where?")).isEmpty();
    }

    private static ChatResponse reply(String value) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(value))));
    }
}
