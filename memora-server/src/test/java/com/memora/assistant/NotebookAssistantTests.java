package com.memora.assistant;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.Mockito.*;

class NotebookAssistantTests {
    @Test
    void checksAnOmittedBirthdayAndKeepsEachDateWithItsSource() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "qwen2.5:3b");
        var mine = new NoteIndex.Hit(1, "我的生日", "2月19日");
        var other = new NoteIndex.Hit(2, "小焦躁生日", "生日是12.31");
        String question = "When is the birthday";
        when(index.indexBatch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(mine, other));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(
                new ChatResponse(List.of(new Generation(new AssistantMessage("[1] February 19")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("[1] December 31")))));
        var result = assistant.ask("alice", question, "en");
        assertThat(result.findings()).extracting(f -> f.source().title(), f -> f.text())
                .containsExactly(tuple("我的生日", "February 19"), tuple("小焦躁生日", "December 31"));
    }

    @Test
    void preservesUnicodeAndIndexesTheEndOfLongNotes() {
        String content = "🍣".repeat(810) + "餐厅".repeat(495) + "末尾";
        var chunks = NoteIndex.split(content);
        assertThat(chunks).hasSize(3);
        assertThat(chunks.getFirst().codePointCount(0, chunks.getFirst().length())).isEqualTo(900);
        assertThat(chunks.getLast()).endsWith("末尾");
        assertThat(NoteIndex.keywordTerms("Sushi 日本料理")).contains("sushi", "日本", "本料", "料理");
    }

    @Test
    void onlyReturnsCitationsFromCurrentOwnedExcerpts() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "qwen2.5:3b");
        var valid = new NoteIndex.Hit(7, "Miku", "Miku serves sushi.");
        var stale = new NoteIndex.Hit(9, "Outdated", "Wasabi");
        when(index.indexBatch("alice")).thenReturn(true);
        when(index.retrieve("alice", "Sushi?")).thenReturn(List.of(valid, stale));
        when(index.stillCurrent("alice", valid)).thenReturn(true);
        String reply = """
                [98] Private
                [2] Outdated
                Uncited claim
                [1] Miku serves sushi.
                """;
        when(chat.call(any(Prompt.class))).thenReturn(new ChatResponse(List.of(new Generation(new AssistantMessage(reply)))));
        var result = assistant.ask("alice", "Sushi?", "en");
        assertThat(result.status()).isEqualTo("answered");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(7L);
    }

    @Test
    void unnumberedSingleSourceMustContainLiteralEvidence() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "qwen2.5:3b");
        var only = new NoteIndex.Hit(17, "Kinka", "我收藏的餐厅在市中心。");
        when(index.indexBatch("alice")).thenReturn(true);
        when(index.retrieve("alice", "位置？")).thenReturn(List.of(only));
        when(index.stillCurrent("alice", only)).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(
                new ChatResponse(List.of(new Generation(new AssistantMessage("Kinka 在市中心。")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("Kinka 在机场。")))));
        assertThat(assistant.ask("alice", "位置？", "zh").status()).isEqualTo("answered");
        assertThat(assistant.ask("alice", "位置？", "zh").status()).isEqualTo("insufficient");
    }

    @Test
    void emptyAndPartiallyIndexedNotebooksSkipGeneration() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "qwen2.5:3b");
        when(index.indexBatch("alice")).thenReturn(false, true);
        assertThat(assistant.ask("alice", "hello", "en").status()).isEqualTo("indexing");
        assertThat(assistant.ask("alice", "hello", "en").status()).isEqualTo("insufficient");
        verifyNoInteractions(chat);
    }
}
