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
    void preparedEvidenceAcceptsTheReadersOwnAnswerAndFallsBackOnMissingFacts() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var note = new NoteIndex.Hit(4, "Weekend", "We had lunch at Pine Cafe.", 0.75, List.of("Weekend", "We had lunch at Pine Cafe."));
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(note));
        when(index.stillCurrent("alice", note)).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(
                new ChatResponse(List.of(new Generation(new AssistantMessage("Pine Cafe")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("UNKNOWN")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("{\"line\":0,\"answer\":\"\"}")))));
        var assistant = new NotebookAssistant(index, chat, "local");
        var first = assistant.ask("alice", "Where did we get lunch?", "en");
        assertThat(first.findings()).extracting(f -> f.text(), f -> f.source().id())
                .containsExactly(tuple("Pine Cafe", 4L));
        verify(chat).call(any(Prompt.class));
        assertThat(assistant.ask("alice", "How much did lunch cost?", "en").status()).isEqualTo("insufficient");
    }

    @Test
    void paraphraseReadsTheIndexedPassageAndChecksTheOriginalLine() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var source = new NoteIndex.Hit(8, "Packing", "My passport is in the second drawer.", 0.72);
        String question = "出国要带的证件放哪儿了？";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(source));
        when(index.stillCurrent("alice", source)).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(
                new ChatResponse(List.of(new Generation(new AssistantMessage("{\"line\":2,\"answer\":\"第二个抽屉。\"}")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("{\"line\":9,\"answer\":\"On the shelf.\"}")))));
        var assistant = new NotebookAssistant(index, chat, "local");
        var answer = assistant.ask("alice", question, "zh");
        assertThat(answer.findings()).extracting(f -> f.text(), f -> f.source().quote())
                .containsExactly(tuple("第二个抽屉。", source.excerpt()));
        assertThat(assistant.ask("alice", question, "zh").findings()).isEmpty();
        verify(index, never()).compactContext(anyString(), anyBoolean());
    }

    @Test
    void semanticRankingPreviewsOnlyASeparatedMatchAndKeepsStrongAlternatives() {
        var visit = new NoteIndex.Hit(1, "Dinner", "We ate out.", 0.68);
        var recipe = new NoteIndex.Hit(2, "Cooking", "Season the rice.", 0.52);
        var anotherVisit = new NoteIndex.Hit(3, "Trip", "We went there too.", 0.63);
        assertThat(NotebookAssistant.clearLeader(List.of(visit, recipe))).isEqualTo(visit);
        assertThat(NotebookAssistant.readingContext(List.of(visit, recipe))).containsExactly(visit);
        assertThat(NotebookAssistant.clearLeader(List.of(visit, anotherVisit))).isNull();
        assertThat(NotebookAssistant.readingContext(List.of(visit, anotherVisit))).containsExactly(visit, anotherVisit);
        assertThat(NotebookAssistant.clearLeader(List.of(recipe))).isNull();
    }

    @Test
    void conversationalNamesUseExplicitEvidenceInDifferentDomainsWithoutInference() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "local");
        String question = "我之前记的那家店叫什么？";
        var intent = NameRecall.parse(question).orElseThrow();
        var expression = intent.categoryPattern();
        var regex = java.util.regex.Pattern.compile(expression, java.util.regex.Pattern.CASE_INSENSITIVE);
        var cafe = new NoteIndex.Hit(9, "周末", "上次去的咖啡馆叫山岚，下次再去。");
        var dinner = new NoteIndex.Hit(4, "Dinner", "Miku is a Japanese sushi restaurant on the waterfront.");
        assertThat(regex.matcher(cafe.excerpt()).find()).isTrue();
        assertThat(regex.matcher(dinner.excerpt()).find()).isTrue();
        assertThat(regex.matcher("My birthday is tomorrow.").find()).isFalse();
        when(index.literalNotes("alice", expression)).thenReturn(List.of(cafe, dinner));
        var result = assistant.ask("alice", question, "zh");
        assertThat(result.status()).isEqualTo("multipleNames");
        assertThat(result.findings()).extracting(f -> f.text(), f -> f.source().id())
                .containsExactly(tuple("山岚", 9L), tuple("Miku", 4L));
        assertThat(NameRecall.parse("What was the name of that shop I saved?").orElseThrow().topic()).isEqualTo("shop");
        var books = NameRecall.parse("那本书叫什么来着？").orElseThrow();
        var book = new NoteIndex.Hit(5, "Reading", "The textbook is named Deep Work.");
        assertThat(java.util.regex.Pattern.compile(books.categoryPattern()).matcher(book.excerpt()).find()).isTrue();
        assertThat(NameRecall.parse("那家店几点关门？")).isEmpty();
        assertThat(assistant.ask("alice", "那家叫什么来着？", "zh").status()).isEqualTo("needSubject");
        verifyNoInteractions(chat);
    }

    @Test
    void unnamedAndSpeculativeSourcesAreDropped() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var note = new NoteIndex.Hit(4, "Weekend", "I visited a bakery but forgot its name.");
        when(index.literalNotes(eq("alice"), anyString())).thenReturn(List.of(note));
        when(chat.call(any(Prompt.class))).thenReturn(new ChatResponse(List.of(new Generation(new AssistantMessage("[1] Imaginary Bakery")))));
        var result = new NotebookAssistant(index, chat, "local").ask("alice", "What was that shop called?", "en");
        assertThat(result.status()).isEqualTo("insufficient");
    }

    @Test
    void paraphrasesReuseNamesOnlyWhileTheSameOwnersSourcesStillMatch() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var first = new NoteIndex.Hit(1, "Weekend", "Meet at Juniper, a café downtown.");
        var edited = new NoteIndex.Hit(1, "Weekend", "Meet at Elm, a café downtown.");
        when(index.literalNotes(eq("alice"), anyString())).thenReturn(List.of(first), List.of(first), List.of(edited));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(
                new ChatResponse(List.of(new Generation(new AssistantMessage("[1] Juniper")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("[1] Elm")))));
        var assistant = new NotebookAssistant(index, chat, "local");
        assertThat(assistant.ask("alice", "那家店叫什么？", "zh").findings().getFirst().text()).isEqualTo("Juniper");
        assertThat(assistant.ask("alice", "我之前记的那家店叫啥来着", "zh").findings().getFirst().text()).isEqualTo("Juniper");
        assertThat(assistant.ask("alice", "那家店叫什么？", "zh").findings().getFirst().text()).isEqualTo("Elm");
        verify(chat, times(2)).call(any(Prompt.class));
    }

    @Test
    void directPhotoLookupReturnsEachOriginalWithoutCallingModels() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "local");
        var one = new NoteIndex.Hit(11, "窗边", "猫趴在窗边");
        var two = new NoteIndex.Hit(14, "花园", "花园里有只猫");
        when(index.matchingPhotos("alice", "猫")).thenReturn(List.of(one, two));
        var result = assistant.ask("alice", "那张猫的照片在哪？", "zh");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(11L, 14L);
        assertThat(PhotoLookup.subject("Where is my photo of the tabby cat?")).contains("tabby cat");
        assertThat(PhotoLookup.subject("Where was my cat photo taken?")).isEmpty();
        verify(index).matchingPhotos("alice", "猫");
        verifyNoMoreInteractions(index);
        verifyNoInteractions(chat);
    }

    @Test
    void arbitraryLookupsReturnSourcesWithoutIndexingOrGeneration() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "local");
        when(index.literalNotes(eq("alice"), anyString())).thenReturn(List.of(new NoteIndex.Hit(1, "我的生日", "2月19日"),
                new NoteIndex.Hit(2, "Alex’s birthday", "December 31")));
        for (String query : List.of("生日", "搜索牙医", "find my train tickets", "Kubernetes", "C++")) {
            assertThat(assistant.ask("alice", query, "zh").findings()).extracting(f -> f.source().id())
                    .containsExactly(1L, 2L);
        }
        assertThat(KeywordLookup.pattern("生日")).contains("birthday");
        assertThat(KeywordLookup.pattern("compare my notes")).isNull();
        verify(index, times(5)).literalNotes(eq("alice"), anyString());
        verifyNoMoreInteractions(index);
        verifyNoInteractions(chat);
    }

    @Test
    void checksAnOmittedBirthdayAndKeepsEachDateWithItsSource() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, "qwen2.5:3b");
        var mine = new NoteIndex.Hit(1, "我的生日", "2月19日");
        var other = new NoteIndex.Hit(2, "小焦躁生日", "生日是12.31");
        String question = "When is the birthday";
        when(index.readyForSearch("alice")).thenReturn(true);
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
    void neverAttachesAPriceToAnUnrelatedBirthdayNote() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var birthday = new NoteIndex.Hit(1, "Birthday", "December 31");
        var coffee = new NoteIndex.Hit(2, "Coffee", "Coffee costs 14 dollars per bag.");
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", "How much is coffee?")).thenReturn(List.of(birthday, coffee));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(new ChatResponse(List.of(new Generation(
                new AssistantMessage("[1] Coffee costs 14 dollars.")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("NONE")))));
        var result = new NotebookAssistant(index,chat,"local").ask("alice","How much is coffee?","en");
        assertThat(result.findings()).extracting(f -> f.source().id(), f -> f.text())
                .containsExactly(tuple(2L,coffee.excerpt()));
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
        when(index.readyForSearch("alice")).thenReturn(true);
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
        when(index.readyForSearch("alice")).thenReturn(true);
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
        when(index.readyForSearch("alice")).thenReturn(false, true);
        assertThat(assistant.ask("alice", "hello", "en").status()).isEqualTo("indexing");
        assertThat(assistant.ask("alice", "hello", "en").status()).isEqualTo("insufficient");
        verifyNoInteractions(chat);
    }
}
