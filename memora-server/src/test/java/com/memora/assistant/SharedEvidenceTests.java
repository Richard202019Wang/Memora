package com.memora.assistant;

import java.util.List;
import java.util.Optional;
import java.util.Set;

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

class SharedEvidenceTests {
    private final ChatModel chat = mock(ChatModel.class);
    private final ShortNoteReader reader = mock(ShortNoteReader.class);
    private final NoteIndex index = mock(NoteIndex.class);
    private final NotebookAssistant assistant = new NotebookAssistant(index, chat, reader, "local", null, true);
    private final NoteIndex.Hit first = new NoteIndex.Hit(9, "Elm", "I lent Jess 18 tools.");
    private final NoteIndex.Hit second = new NoteIndex.Hit(17, "Larch", "Jess lent me 80 tools.");
    private final NoteIndex.Hit last = new NoteIndex.Hit(35, "Ash", "I lent Remy 5 tools.");
    private final List<NoteIndex.Hit> hits = List.of(first, second, last);
    private final String question = "How many tools did I lend out to each person?";

    @BeforeEach
    void prepare() {
        when(index.readyForSearch("owner")).thenReturn(true);
        when(index.retrieve("owner", question)).thenReturn(hits);
        when(index.stillCurrent(eq("owner"), any())).thenReturn(true);
    }

    private List<Long> sources() {
        return assistant.ask("owner", question, "en").findings().stream().map(f -> f.source().id()).toList();
    }

    @Test
    void agreementsCoverTheTailWithoutRepeatingTheSameChecks() {
        when(reader.select(List.of(first, second), question)).thenReturn(List.of(first));
        when(reader.select(List.of(last), question)).thenReturn(List.of(last));
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(9L, 35L))));
        assertThat(sources()).containsExactly(9L, 35L);
        verify(reader, times(2)).select(anyList(), eq(question));
        verify(reader).readGroup(hits, question);
        verify(reader, never()).contributions(anyList(), anyString());
        verify(reader, never()).supports(any(), anyString());
    }

    @Test
    void aLongListRequiresAgreementAcrossDifferentNeighbors() {
        var more = new NoteIndex.Hit(37, "Pine", "I lent Liz 12 tools.");
        var set = List.of(first, second, last, more);
        var all = Optional.of(Set.of(9L, 35L, 37L));
        when(index.retrieve("owner", question)).thenReturn(set);
        when(reader.select(List.of(first, second), question)).thenReturn(List.of(first));
        when(reader.readGroup(set, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(all.orElseThrow())));
        when(reader.scope(List.of(first, last, second, more), question)).thenReturn(all);
        assertThat(sources()).containsExactly(9L, 35L, 37L);
        verify(reader).readGroup(set, question);
        verify(reader).scope(List.of(first, last, second, more), question);
        verify(reader, never()).contributions(anyList(), anyString());
    }

    @Test
    void reversingTheListCanAlsoConfirmMoreThanTwoIndependentFacts() {
        var all = Set.of(9L, 17L, 35L);
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(all)));
        when(reader.scope(hits.reversed(), question)).thenReturn(Optional.of(all));
        assertThat(sources()).containsExactly(9L, 17L, 35L);
        verify(reader, never()).itemize(anyList(), anyString());
    }

    @Test
    void itemCluesMayNotIntroduceANewSetOfSources() {
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(9L, 17L))));
        when(reader.scope(hits.reversed(), question)).thenReturn(Optional.of(Set.of(9L, 35L)));
        when(reader.itemize(hits, question)).thenReturn(Set.of(17L, 35L));
        when(reader.scope(List.of(first, second), question)).thenReturn(Optional.of(Set.of(9L)));
        when(reader.scope(List.of(first, last), question)).thenReturn(Optional.of(Set.of(9L, 35L)));
        assertThat(sources()).containsExactly(9L, 35L);
    }

    @Test
    void anItemizedReadCanResolveConflictingListsBeforePairwiseExpansion() {
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(9L, 17L))));
        when(reader.scope(hits.reversed(), question)).thenReturn(Optional.of(Set.of(9L, 35L)));
        when(reader.itemize(hits, question)).thenReturn(Set.of(9L, 35L));
        assertThat(sources()).containsExactly(9L, 35L);
        verify(reader, times(1)).scope(anyList(), anyString());
        verify(reader, never()).contributions(anyList(), anyString());
    }

    @Test
    void aRewordedClueNeedsAUniqueOwnerAndAnIndependentLiteralMatch() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"answers\":[\"18\",\"Remy got the tools\"]}"),
                response("{\"answers\":[\"Jess got the tools\",\"Remy got the tools\"]}"));
        assertThat(real.itemize(hits, question)).containsExactlyInAnyOrder(9L, 35L);
        assertThat(real.itemize(hits, question)).isEmpty();
    }

    @Test
    void eachItemNeedsAnUnambiguousLiteralValueOutsideTheQuestion() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"answers\":[\"18\",\"5\"]}"),
                response("{\"answers\":[\"18\",\"80.1\"]}"),
                response("{\"answers\":[\"tools\"]}"),
                response("{\"answers\":[\"lent\"]}"),
                response("{\"answers\":[\"5\""));
        assertThat(real.itemize(hits, question)).containsExactlyInAnyOrder(9L, 35L);
        assertThat(real.itemize(hits, question)).isEmpty();
        assertThat(real.itemize(hits, question)).isEmpty();
        assertThat(real.itemize(hits, question)).isEmpty();
        assertThat(real.itemize(hits, question)).isEmpty();
    }

    @Test
    void disputedSetReopensEvenAnUnselectedTailAndChecksForReversedRoles() {
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(9L, 17L))));
        when(reader.scope(List.of(first, second), question)).thenReturn(Optional.of(Set.of(9L)));
        when(reader.scope(List.of(first, last), question)).thenReturn(Optional.of(Set.of(9L, 35L)));
        assertThat(sources()).containsExactly(9L, 35L);
    }

    @Test
    void anUnconfirmedValueCannotOverrideTwoEmptyReadings() {
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(17L))));
        when(reader.scope(hits.reversed(), question)).thenReturn(Optional.of(Set.of()));
        when(reader.witness(second, question)).thenReturn(true);
        assertThat(sources()).isEmpty();
        verify(reader).scope(hits.reversed(), question);
    }

    @Test
    void repeatingTheSameExtractionIsNotIndependentEvidence() {
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(17L))));
        when(reader.witness(second, question)).thenReturn(false);
        assertThat(sources()).isEmpty();
        verify(reader).witness(second, question);
    }

    @Test
    void orderDependentAlternativesAreComparedBeforeReturningOne() {
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(9L))));
        when(reader.scope(hits.reversed(), question)).thenReturn(Optional.of(Set.of(17L)));
        when(reader.witness(first, question)).thenReturn(true);
        when(reader.contributions(List.of(first, second), question)).thenReturn(Set.of(9L));
        assertThat(sources()).containsExactly(9L);
        verify(reader).contributions(List.of(first, second), question);
    }

    @Test
    void aSecondLocalMatchMustAlsoContributeBesideTheAgreedSource() {
        when(reader.select(List.of(first, second), question)).thenReturn(List.of(first, second));
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(9L))));
        when(reader.supports(second, question)).thenReturn(ShortNoteReader.Support.YES);
        when(reader.contributions(List.of(first, second), question)).thenReturn(Set.of(9L));
        assertThat(sources()).containsExactly(9L);
    }

    @Test
    void localAgreementSurvivesAnEmptyGlobalExtractionAndOwnershipIsRechecked() {
        when(reader.select(List.of(first, second), question)).thenReturn(List.of(first));
        when(reader.select(List.of(last), question)).thenReturn(List.of(last));
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of())));
        when(reader.supports(any(), eq(question))).thenReturn(ShortNoteReader.Support.YES);
        when(index.stillCurrent("owner", first)).thenReturn(false);
        assertThat(sources()).containsExactly(35L);
    }

    @Test
    void combinedPhrasesNeedIndependentGroundingAndNeverBecomeTheAnswer() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"answers\":[\"Jess got 18 and Remy got 5.\"]}"),
                response("{\"answer\":\"18 for Jess and 5 for Remy\",\"sources\":[\"A\",\"C\"]}"));
        var group = real.readGroup(hits, question).orElseThrow();
        assertThat(group.complete()).isFalse();
        assertThat(group.exact()).isEmpty();
        assertThat(group.clues()).containsExactlyInAnyOrder(9L, 35L);
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(group));
        var confirmation = real.corroborate(hits, question, ShortNoteReader.Review.ANSWER);
        when(reader.corroborate(hits, question, ShortNoteReader.Review.ANSWER)).thenReturn(confirmation);
        var response = assistant.ask("owner", question, "en");
        assertThat(response.findings()).extracting(NotebookAssistant.Finding::text)
                .containsExactly(first.excerpt(), last.excerpt());
        verify(reader, never()).contributions(anyList(), anyString());
    }

    @Test
    void oneBadPhraseRetainsLiteralMatchesButCannotAuthorizeTheWholeSet() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"answers\":[\"18\",\"999\"]}"));
        var group = real.readGroup(hits, question).orElseThrow();
        assertThat(group.complete()).isFalse();
        assertThat(group.exact()).containsExactly(9L);
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(group));
        assertThat(sources()).isEmpty();
        verify(reader, never()).corroborate(anyList(), anyString(), any());
    }

    @Test
    void conflictingTargetsNeedDistinctSupportInTheCitedBodies() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        var entries = List.of(first, new NoteIndex.Hit(17, "Larch", "Hazel lent me 80 tools."), last);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"actor\":\"I\",\"action\":\"lend\",\"target\":\"Jess and Remy\",\"sources\":[\"A\",\"C\"]}"),
                response("{\"actor\":\"I\",\"action\":\"lend\",\"target\":\"Jess and Remy\",\"sources\":[\"A\",\"C\"]}"));
        assertThat(real.corroborate(hits, question, ShortNoteReader.Review.ROLES)).isEmpty();
        var confirmed = real.corroborate(entries, question, ShortNoteReader.Review.ROLES);
        assertThat(confirmed).containsExactlyInAnyOrder(9L, 35L);
        when(reader.select(List.of(first, second), question)).thenReturn(List.of(first));
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(9L, 17L, 35L))));
        when(reader.corroborate(hits, question, ShortNoteReader.Review.ROLES)).thenReturn(confirmed);
        assertThat(sources()).containsExactly(9L, 35L);
    }

    @Test
    void aRoleListCannotSilentlyDropAnIndependentlySupportedThirdSource() {
        var all = Set.of(9L, 17L, 35L);
        when(reader.select(List.of(first, second), question)).thenReturn(List.of(first, second));
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(all)));
        when(reader.corroborate(hits, question, ShortNoteReader.Review.ROLES)).thenReturn(Set.of(9L, 35L));
        when(reader.scope(List.of(first, last, second), question)).thenReturn(Optional.of(all));
        assertThat(sources()).containsExactly(9L, 17L, 35L);
        verify(reader).stableRoles(hits, question, Set.of(9L, 35L));
    }

    @Test
    void aRoleRecheckMustMatchTheSameSourcesAfterReversingLocalLabels() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"actor\":\"I\",\"action\":\"lent\",\"target\":\"tools\",\"sources\":[\"C\",\"B\"]}"),
                response("{\"actor\":\"I\",\"action\":\"lent\",\"target\":\"tools\",\"sources\":[\"A\",\"B\"]}"));
        assertThat(real.stableRoles(hits, question, Set.of(9L, 17L))).isTrue();
        assertThat(real.stableRoles(hits, question, Set.of(9L, 17L))).isFalse();
    }

    @Test
    void decimalFragmentsAndThousandSeparatorsCannotSupplyAnExactValue() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        var entries = List.of(new NoteIndex.Hit(1, "A", "18.5 litres"), new NoteIndex.Hit(2, "B", "1,200 units"));
        when(chat.call(any(Prompt.class))).thenReturn(response("{\"A\":\"18\",\"B\":\"200\"}"),
                response("{\"A\":\"18.5\",\"B\":\"1,200\"}"));
        assertThat(real.contributions(entries, question)).isEmpty();
        assertThat(real.contributions(entries, question)).containsExactlyInAnyOrder(1L, 2L);
        assertThat(EvidenceAlignment.backed(hits, "Who is REMY?", "Remy", 3)).isEmpty();
    }

    @Test
    void sharedTermsQuestionEchoesAndPartialValuesDoNotIdentifySources() {
        var entries = List.of(new NoteIndex.Hit(31, "One", "蓝皮手册 180"),
                new NoteIndex.Hit(32, "Two", "红皮手册 180"));
        assertThat(EvidenceAlignment.backed(entries, "红皮手册", "红皮手册 18 180", 3)).isEmpty();
        assertThat(EvidenceAlignment.backed(entries, "哪些", "蓝皮手册 180", 3)).containsExactly(31L);
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"answer\":\"18\",\"sources\":[\"C\"]}"),
                response("{\"answer\":\"18\",\"sources\":[\"Z\"]}"),
                response("{\"answer\":\"18\",\"sources\":[\"A\",\"A\"]}"),
                response("{\"answer\":\"18\",\"sources\":[\"A\"],\"other\":42}"));
        for (int i = 0; i < 4; i++) assertThat(real.corroborate(hits, question, ShortNoteReader.Review.ANSWER)).isEmpty();
    }

    @Test
    void aFailedWitnessReopensAlternativesWithoutAcceptingTheRejectedSource() {
        when(reader.readGroup(hits, question)).thenReturn(Optional.of(ShortNoteReader.Group.literal(Set.of(17L))));
        when(reader.corroborate(hits, question, ShortNoteReader.Review.ANSWER)).thenReturn(Set.of(35L));
        when(reader.contributions(List.of(second, last), question)).thenReturn(Set.of(35L));
        assertThat(sources()).containsExactly(35L);
    }

    @Test
    void malformedOutputSharedValuesAndPartialNumbersAreNotARejection() {
        var real = new ShortNoteReader(chat, new ObjectMapper(), "local", false);
        when(chat.call(any(Prompt.class))).thenReturn(
                response("{\"answers\":[\"18\",\"5\"]}"), response("{\"answers\":[]}"),
                response("{\"answers\":[\"tools\"]}"), response("{\"answers\":[\"8\"]}"),
                response("{\"answers\":[\"18\",\"made up\"]}"), response("{\"answers\":[18]}"),
                response("{\"answers\":[\"18\""), response("{\"answers\":[\"\"]}"),
                response("{\"answers\":[\"18\",\"18\"]}"));
        assertThat(real.scope(hits, question)).hasValue(Set.of(9L, 35L));
        assertThat(real.scope(hits, question)).hasValue(Set.of());
        for (int i = 0; i < 7; i++) assertThat(real.scope(hits, question)).isEmpty();
    }

    private static ChatResponse response(String text) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(text))));
    }
}
