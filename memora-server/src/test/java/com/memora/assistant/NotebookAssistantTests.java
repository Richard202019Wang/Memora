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
    void nearestTextWithoutAnAnchorNeedsIndependentSupport() {
        var index = mock(NoteIndex.class);
        var reader = mock(ShortNoteReader.class);
        var assistant = new NotebookAssistant(index, mock(ChatModel.class), reader, "local");
        var weak = new NoteIndex.Hit(7, "Travel", "The ferry is on Tuesday.", .31, List.of(), false, true);
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(weak));
        when(index.stillCurrent("alice", weak)).thenReturn(true);
        when(reader.supports(weak, "When is the show?")).thenReturn(ShortNoteReader.Support.NO);
        assertThat(assistant.ask("alice", "When is the show?", "en").findings()).isEmpty();
        when(reader.supports(weak, "When do we sail?")).thenReturn(ShortNoteReader.Support.YES);
        when(reader.select(List.of(weak), "When do we sail?")).thenReturn(List.of(weak));
        assertThat(assistant.ask("alice", "When do we sail?", "en").findings())
                .extracting(f -> f.source().id()).containsExactly(7L);
    }

    @Test
    void nameTemplatesAndUnfamiliarWordingUseTheSameEvidenceSelection() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var reader = mock(ShortNoteReader.class);
        var hits = List.of(new NoteIndex.Hit(1, "工具", "我给那台旧收音机起名叫星火。", .65));
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(hits);
        when(index.stillCurrent("alice", hits.getFirst())).thenReturn(true);
        var assistant = new NotebookAssistant(index, chat, reader, "local");
        for (String question : List.of("那台收音机叫什么？", "我给听广播的老伙计取了个啥外号来着？")) {
            when(reader.select(hits, question)).thenReturn(hits);
            var result = assistant.ask("alice", question, "zh");
            assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(1L);
            verify(reader).select(hits, question);
        }
        verifyNoInteractions(chat);
    }

    @Test
    void oneSelectionReturnsTheWholeLocationFromEachCurrentSource() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var selector = mock(ShortNoteReader.class);
        var passport = new NoteIndex.Hit(1, "证件", "护照在书桌右边的第二个抽屉。", .8);
        var permit = new NoteIndex.Hit(2, "证件夹", "居留证在门边蓝色柜子的上层。", .7);
        var hits = List.of(passport, permit);
        var question = "那两个证件都放在哪儿来着？";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(hits);
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(selector.select(hits, question)).thenReturn(hits);

        var answer = new NotebookAssistant(index, chat, selector, "local").ask("alice", question, "zh");
        assertThat(answer.findings()).extracting(f -> f.text(), f -> f.source().id())
                .containsExactly(tuple(passport.excerpt(), 1L), tuple(permit.excerpt(), 2L));
        verify(selector).select(hits, question);
        verifyNoInteractions(chat);
    }

    @Test
    void shortQuotesKeepTheFactWhenTheReaderCopiesOnlyItsSubjectOrNumber() {
        var date = new NotebookAssistant.Citation(1, "Dad's birthday", "Dad's birthday is October 8.");
        assertThat(new NotebookAssistant.Finding("Dad", date).text()).isEqualTo(date.quote());
        assertThat(new NotebookAssistant.Finding(date.title(), date).text()).isEqualTo(date.quote());
        assertThat(new NotebookAssistant.Finding("8", date).text()).isEqualTo(date.quote());
        assertThat(new NotebookAssistant.Finding("October 8", date).text()).isEqualTo("October 8");
    }

    @Test
    void fullScanChecksLaterPassagesAndNeverCallsRankedRetrieval() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var extractor = mock(ShortNoteReader.class);
        var early = new NoteIndex.Hit(10, "Trip", "We packed the night before.", 0, List.of(), false, true);
        var late = new NoteIndex.Hit(10, "Trip", "The key was in the green bag.", 0, List.of(), false, true);
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.lastNoteId("alice")).thenReturn(10L);
        when(index.scanPage("alice", 10, 0, -1)).thenReturn(List.of(new NoteIndex.Passage(0, early)));
        when(index.scanPage("alice", 10, 10, 0)).thenReturn(List.of(new NoteIndex.Passage(1, late)));
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"line\":0,\"answer\":\"\"}"),
                response("{\"line\":2,\"answer\":\"green bag\"}"));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        var progress = mock(NotebookAssistant.Progress.class);
        var result = new NotebookAssistant(index, chat, extractor, "local").ask("alice", "Where was the key?", "en", progress, true);
        assertThat(result.findings()).extracting(f -> f.source().quote()).containsExactly(late.excerpt());
        verify(progress).reviewed(2);
        verify(index, never()).retrieve(anyString(), anyString());
    }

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
        var assistant = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local");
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
        var assistant = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local");
        var answer = assistant.ask("alice", question, "zh");
        assertThat(answer.findings()).extracting(f -> f.text(), f -> f.source().quote())
                .containsExactly(tuple("第二个抽屉。", source.excerpt()));
        assertThat(assistant.ask("alice", question, "zh").findings()).isEmpty();
        verify(index, times(2)).retrieve("alice", question);
    }

    @Test
    void anImpossibleImageActionFallsBackToTheTextEvidence() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var hit = new NoteIndex.Hit(5, "Check-in", "The spare key is in the drawer.", .73,
                List.of("Check-in", "The spare key is in the drawer."));
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(hit));
        when(index.stillCurrent("alice", hit)).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("OPEN_IMAGE"), response("{\"line\":2,\"answer\":\"in the drawer\"}"));
        var answer = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", "Where did I leave the key?", "en");
        assertThat(answer.findings()).extracting(f -> f.text(), f -> f.source().id()).containsExactly(tuple("in the drawer", 5L));
    }

    @Test
    void readsALongerWrittenNoteAndSelectsTheEvidenceInOneCall() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var hit = new NoteIndex.Hit(5, "Trip", "The key is in the drawer. The lodge faces the lake.", .73,
                List.of("Trip", "The key is in the drawer.", "The lodge faces the lake."));
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(hit));
        when(index.stillCurrent("alice", hit)).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"line\":2,\"answer\":\"in the drawer\"}"));
        var answer = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", "Where did I leave the key?", "en");
        assertThat(answer.findings()).extracting(f -> f.text(), f -> f.source().quote())
                .containsExactly(tuple("in the drawer", "The key is in the drawer."));
        verify(chat).call(any(Prompt.class));
    }

    @Test
    void semanticRankingPreviewsOnlyASeparatedMatchAndKeepsStrongAlternatives() {
        var visit = new NoteIndex.Hit(1, "Dinner", "We ate out.", 0.68);
        var recipe = new NoteIndex.Hit(2, "Cooking", "Season the rice.", 0.52);
        var anotherVisit = new NoteIndex.Hit(3, "Trip", "We went there too.", 0.63);
        assertThat(NotebookAssistant.clearLeader(List.of(visit, recipe))).isEqualTo(visit);
        assertThat(NotebookAssistant.clearLeader(List.of(visit, anotherVisit))).isNull();
        assertThat(NotebookAssistant.clearLeader(List.of(recipe))).isNull();
    }

    @Test
    void differentlyWordedPhotoRequestsReadBothTheImageAndTheTextOnlyCandidate() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local");
        var photo = new NoteIndex.Hit(1, "Window", "A tabby is sleeping.", .70, List.of(), true);
        var diary = new NoteIndex.Hit(2, "Pet shop", "Bought cat food.", .69);
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(photo, diary));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        for (String question : List.of("那张猫的照片在哪？", "Show me the sleepy furball I snapped")) {
            when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"OPEN_IMAGE\",\"2\":\"\"}"), response("{\"1\":\"\"}"));
            var result = assistant.ask("alice", question, "en");
            assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(1L);
            verify(index).retrieve("alice", question);
        }
    }

    @Test
    void shopNameLookupIncludesRelevantNotesWithoutTheCategoryWord() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var literal = new NoteIndex.Hit(1, "周末", "上次去的咖啡店叫山岚。", .70, List.of(), false);
        var semantic = new NoteIndex.Hit(2, "Friday", "We ate lunch at Juniper.", .47);
        String q = "我之前记的那家店叫什么？";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", q)).thenReturn(List.of(literal, semantic));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"山岚\",\"2\":\"\"}"), response("\"Juniper\""));
        var answer = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", q, "zh");
        assertThat(answer.status()).isEqualTo("answered");
        assertThat(answer.findings()).extracting(f -> f.text()).containsExactly("山岚", "Juniper");
    }

    @Test
    void anAdditionalSourceNeedsAnExactQuoteAndAnIndependentLineSelection() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var reader = mock(ShortNoteReader.class);
        var first = new NoteIndex.Hit(1, "North", "The north library closes at eight.", .76);
        var second = new NoteIndex.Hit(2, "South", "The south library closes at six.", .41);
        var cafe = new NoteIndex.Hit(3, "Cafe", "The kitchen closes at four.", .40);
        String question = "When do my libraries close?";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(first, second, cafe));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(reader.additionalEvidence(eq(second), eq(question), any())).thenReturn(second.excerpt());
        when(reader.additionalEvidence(eq(cafe), eq(question), any())).thenReturn(cafe.excerpt());
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"eight\",\"2\":\"\",\"3\":\"\"}"),
                response("{\"line\":1,\"answer\":\"6 pm\"}"), response("{\"line\":0,\"answer\":\"\"}"));
        var result = new NotebookAssistant(index, chat, reader, "local").ask("alice", question, "en");
        assertThat(result.findings()).extracting(f -> f.source().id(), f -> f.source().quote())
                .containsExactly(tuple(1L, first.excerpt()), tuple(2L, second.excerpt()));
    }

    @Test
    void anEarlierLineDecisionCanValidateANewQuoteWithoutReadingTheSamePassageAgain() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var reader = mock(ShortNoteReader.class);
        var first = new NoteIndex.Hit(1, "North", "Returns go to the north desk.", .76);
        var second = new NoteIndex.Hit(2, "South", "Returns go to the south counter.", .60);
        var other = new NoteIndex.Hit(3, "Workshop", "Repairs go to the back office.", .55);
        String question = "Which counters accept returns?";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(first, second, other));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(reader.additionalEvidence(eq(second), eq(question), any())).thenReturn("south counter");
        when(reader.additionalEvidence(eq(other), eq(question), any())).thenReturn("back office");
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"north desk\",\"2\":\"South\",\"3\":\"Workshop\"}"),
                response("{\"line\":1,\"answer\":\"southern desk\"}"), response("{\"line\":0,\"answer\":\"\"}"));
        var result = new NotebookAssistant(index, chat, reader, "local").ask("alice", question, "en");
        assertThat(result.findings()).extracting(f -> f.source().id(), f -> f.text())
                .containsExactly(tuple(1L, "north desk"), tuple(2L, "south counter"));
        verify(chat, times(3)).call(any(Prompt.class));
    }

    @Test
    void aShortEvidenceReviewKeepsEveryApplicableInstructionAndRejectsARelatedEvent() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var reader = mock(ShortNoteReader.class);
        var pickup = new NoteIndex.Hit(1, "Pickup", "Collect the tickets at gate C before noon.", .78);
        var other = new NoteIndex.Hit(2, "Timetable", "Doors open at 6 pm.", .61);
        String question = "Where and when do I pick up the tickets?";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(pickup, other));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(reader.select(List.of(pickup, other), question)).thenReturn(List.of(pickup));
        when(reader.supports(other, question)).thenReturn(ShortNoteReader.Support.NO);
        var assistant = new NotebookAssistant(index, chat, reader, "local");
        assertThat(assistant.ask("alice", question, "en").findings()).extracting(f -> f.source().quote())
                .containsExactly(pickup.excerpt());
        verifyNoInteractions(chat);

        var extra = new NoteIndex.Hit(3, "Saturday tickets", "Pick up Saturday tickets at the kiosk by 10 am.", .62);
        when(index.retrieve("alice", question)).thenReturn(List.of(pickup, extra));
        when(reader.select(List.of(pickup, extra), question)).thenReturn(List.of(pickup));
        when(reader.supports(extra, question)).thenReturn(ShortNoteReader.Support.YES);
        assertThat(assistant.ask("alice", question, "en").findings()).extracting(f -> f.text())
                .containsExactly(pickup.excerpt(), extra.excerpt());
        verifyNoInteractions(chat);
    }

    @Test
    void confirmingAnOmittedSourceStopsWhenBothReadersRejectIt() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var meal = new NoteIndex.Hit(1, "Friday", "We ate sushi at Miku.", .76);
        var recipe = new NoteIndex.Hit(2, "Cooking", "Add vinegar to sushi rice.", .53);
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(meal, recipe));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"Miku\",\"2\":\"\"}"), response("\"\""), response("{\"line\":0,\"answer\":\"\"}"));
        var answer = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", "Where did we go for sushi?", "en");
        assertThat(answer.findings()).extracting(f -> f.source().id()).containsExactly(1L);
        verify(chat, times(3)).call(any(Prompt.class));
    }

    @Test
    void independentlyChecksBothSourcesWhenTheFirstReaderLeavesBothEmpty() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var first = new NoteIndex.Hit(1, "My birthday", "It is February 19.", .64);
        var second = new NoteIndex.Hit(2, "Another birthday", "It is December 31.", .53);
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(first, second));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"\",\"2\":\"\"}"),
                response("\"February 19\""), response("\"\""), response("{\"line\":1,\"answer\":\"December 31\"}"));
        var result = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", "When are the birthdays?", "en");
        assertThat(result.findings()).extracting(f -> f.text(), f -> f.source().id(), f -> f.source().quote())
                .containsExactly(tuple("February 19", 1L, first.excerpt()), tuple("December 31", 2L, second.excerpt()));
    }

    @Test
    void aTextOnlyCandidateCannotFulfilAnImageRequest() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var text = new NoteIndex.Hit(1, "Cat", "Cat food", .75, List.of("Cat", "Cat food"));
        var photo = new NoteIndex.Hit(2, "Window", "A tabby curled up.", .52, List.of(), true);
        String question = "Show me the little furball I snapped";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(text, photo));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"OPEN_IMAGE\",\"2\":\"OPEN_IMAGE\"}"));
        var answer = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", question, "en");
        assertThat(answer.findings()).extracting(f -> f.text(), f -> f.source().id())
                .containsExactly(tuple("Window", 2L));
    }

    @Test
    void cacheRechecksTheCandidatesAndSeparatesQuestionLanguageAndOwner() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local");
        var original = new NoteIndex.Hit(1, "Friday", "Ate at Juniper.");
        var edited = new NoteIndex.Hit(1, "Friday", "Ate at Elm.");
        String question = "What was that shop called?";
        when(index.readyForSearch(anyString())).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(original), List.of(original), List.of(edited));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"Juniper\"}"), response("{\"1\":\"Elm\"}"), response("{\"1\":\"Elm\"}"));
        assertThat(assistant.ask("alice", question, "en").findings().getFirst().text()).isEqualTo("Juniper");
        assertThat(assistant.ask("alice", question, "en").findings().getFirst().text()).isEqualTo("Juniper");
        assertThat(assistant.ask("alice", question, "en").findings().getFirst().text()).isEqualTo("Elm");
        assertThat(assistant.ask("alice", question, "zh").findings().getFirst().text()).isEqualTo("Elm");
        assertThat(assistant.ask("bob", question, "en").findings()).isEmpty();
        verify(chat, times(3)).call(any(Prompt.class));
    }

    private static ChatResponse response(String text) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(text))));
    }

    @Test
    void checksEachBirthdayAndKeepsEachDateWithItsSource() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "qwen2.5:3b");
        var mine = new NoteIndex.Hit(1, "我的生日", "2月19日");
        var other = new NoteIndex.Hit(2, "小焦躁生日", "生日是12.31");
        String question = "When is the birthday";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", question)).thenReturn(List.of(mine, other));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"1\":\"February 19\",\"2\":\"December 31\"}"), response("2月19日"), response("12.31"));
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
                new AssistantMessage("{\"1\":\"Coffee costs 14 dollars.\",\"2\":\"\"}")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("NONE")))));
        var result = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice","How much is coffee?","en");
        assertThat(result.findings()).extracting(f -> f.source().id(), f -> f.text())
                .containsExactly(tuple(2L,coffee.excerpt()));
    }

    @Test
    void aPlaceCopiedFromOneNoteCannotBeAttributedToARecipe() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var visit = new NoteIndex.Hit(7, "Visit", "We ate at Miku on the waterfront.");
        var recipe = new NoteIndex.Hit(8, "Rice", "Add vinegar.");
        String q = "Where did we go for sushi last time?";
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", q)).thenReturn(List.of(visit, recipe));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"Miku\",\"2\":\"waterfront\"}"));
        var result = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", q, "en");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(7L);
    }

    @Test
    void aParaphrasedClaimNeedsEvidenceFromItsOwnNote() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var visit = new NoteIndex.Hit(7, "周五晚饭", "在湖边的 Miku 吃了寿司。", .72);
        var recipe = new NoteIndex.Hit(8, "做饭", "寿司米要加醋。", .58);
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve(eq("alice"), anyString())).thenReturn(List.of(visit, recipe));
        when(index.stillCurrent(eq("alice"), any())).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"1\":\"Miku\",\"2\":\"At the lake\"}"), response("UNKNOWN"));
        var result = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", "Where did we eat?", "en");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(7L);
        verify(chat, times(2)).call(any(Prompt.class));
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
        var assistant = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "qwen2.5:3b");
        var valid = new NoteIndex.Hit(7, "Miku", "Miku serves sushi.");
        var stale = new NoteIndex.Hit(9, "Outdated", "Wasabi");
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", "Sushi?")).thenReturn(List.of(valid, stale));
        when(index.stillCurrent("alice", valid)).thenReturn(true);
        String reply = """
                {"98":"Private","2":"Outdated","1":"Miku serves sushi."}
                """;
        when(chat.call(any(Prompt.class))).thenReturn(new ChatResponse(List.of(new Generation(new AssistantMessage(reply)))));
        var result = assistant.ask("alice", "Sushi?", "en");
        assertThat(result.status()).isEqualTo("answered");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(7L);
    }

    @Test
    void requiresAnExplicitSourceFieldForGeneratedAnswers() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var assistant = new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "qwen2.5:3b");
        var only = new NoteIndex.Hit(17, "Kinka", "我收藏的餐厅在市中心。");
        when(index.readyForSearch("alice")).thenReturn(true);
        when(index.retrieve("alice", "位置？")).thenReturn(List.of(only));
        when(index.stillCurrent("alice", only)).thenReturn(true);
        when(chat.call(any(Prompt.class))).thenReturn(
                new ChatResponse(List.of(new Generation(new AssistantMessage("{\"1\":\"Kinka 在市中心。\"}")))),
                new ChatResponse(List.of(new Generation(new AssistantMessage("Kinka 在机场。")))));
        assertThat(assistant.ask("alice", "位置？", "zh").status()).isEqualTo("answered");
        assertThat(new NotebookAssistant(index, chat, mock(ShortNoteReader.class), "local").ask("alice", "位置？", "zh").status()).isEqualTo("insufficient");
    }

    @Test
    void emptyAndPartiallyIndexedNotebooksSkipGeneration() {
        var index = mock(NoteIndex.class);
        var chat = mock(ChatModel.class);
        var reader = mock(ShortNoteReader.class);
        var assistant = new NotebookAssistant(index, chat, reader, "qwen2.5:3b");
        when(index.readyForSearch("alice")).thenReturn(false, true);
        assertThat(assistant.ask("alice", "hello", "en").status()).isEqualTo("indexing");
        verifyNoInteractions(reader);
        assertThat(assistant.ask("alice", "hello", "en").status()).isEqualTo("insufficient");
        verify(reader).foreground(true);
        verify(reader).foreground(false);
        verifyNoInteractions(chat);
    }
}
