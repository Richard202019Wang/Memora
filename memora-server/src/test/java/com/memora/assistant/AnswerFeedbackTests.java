package com.memora.assistant;

import java.util.List;

import com.memora.memory.CreateMemoryRequest;
import com.memora.memory.MemoryService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@WithMockUser("alice")
@Transactional
class AnswerFeedbackTests {
    private static final String ASK = "/api/v1/assistant";
    private static final String API = ASK + "/feedback";
    private static final String QUESTION = "What did I order?";
    private static final String QUERY = "{\"question\":\"What did I order?\",\"language\":\"en\"}";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired AnswerFeedback feedback;
    @Autowired MemoryService notes;
    @MockitoBean NoteIndex index;
    @MockitoBean FeedbackMatcher matcher;

    long linked, rejected, privateNote;

    @BeforeEach
    void prepare(@Autowired JdbcClient db) {
        db.sql("INSERT INTO accounts (username,password_hash) VALUES ('alice','unused'), ('bob','unused')").update();
        linked = notes.create("alice", new CreateMemoryRequest("Receipt", "Purchased a red bicycle at 10% off.")).id();
        rejected = notes.create("alice", new CreateMemoryRequest("Receipt", "Sold a blue bicycle.")).id();
        privateNote = notes.create("bob", new CreateMemoryRequest("Private", "A private order at 10% off.")).id();
        when(index.readyForSearch("alice")).thenReturn(true);
    }

    private String input(long included, long excluded) {
        return """
                {"question":"What did I order?","kind":"correction","sourceIds":[%d],"rejectedIds":[%d],
                 "answer":"A red bike","reason":"I sold the blue one."}
                """.formatted(included,excluded);
    }

    private long save() throws Exception {
        var response = mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(input(linked,rejected)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sources[0].id").value(linked))
                .andExpect(jsonPath("$.rejected[0].id").value(rejected))
                .andExpect(jsonPath("$.stale").value(false)).andReturn().getResponse();
        return json.readTree(response.getContentAsByteArray()).get("id").asLong();
    }

    @Test
    void bothAnswerTransportsReturnCorrectionsWithTheirActualSources() throws Exception {
        long id = save();
        mvc.perform(post(ASK).with(csrf()).contentType(APPLICATION_JSON).content(QUERY))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("answered"))
                .andExpect(jsonPath("$.findings.length()").value(1))
                .andExpect(jsonPath("$.findings[0].source.quote").value("Purchased a red bicycle at 10% off."))
                .andExpect(jsonPath("$.sourceVersions." + linked).value(0))
                .andExpect(jsonPath("$.correction.id").value(id))
                .andExpect(jsonPath("$.correction.answer").value("A red bike"));
        var stream = mvc.perform(post(ASK+"/stream").with(csrf()).contentType(APPLICATION_JSON).content(QUERY))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(stream).contains("\"event\":\"result\"", "A red bike").doesNotContain("Sold a blue bicycle.");
        verify(matcher, never()).paraphrase(anyString(),anyString());
    }

    @Test
    void votesRequireCsrfAndNeverOverrideAnExistingCorrection() throws Exception {
        String vote = "{\"question\":\"What did I order?\",\"kind\":\"incorrect\"}";
        mvc.perform(post(API).contentType(APPLICATION_JSON).content(vote)).andExpect(status().isForbidden());
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(vote)).andExpect(status().isOk());
        assertThat(feedback.match("alice",QUESTION)).isEmpty();
        long id = save();
        assertThat(feedback.list("alice")).hasSize(1);
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(vote)).andExpect(status().isConflict());
        assertThat(feedback.get("alice",id).kind()).isEqualTo("correction");
    }

    @Test
    void updatingInFlightInvalidatesTheOldDecisionAndDeletingRestoresTheBaseline() throws Exception {
        long id = save();
        var old = feedback.match("alice",QUESTION).orElseThrow();
        String changed = "{\"revision\":1,\"question\":\"What did I order?\",\"kind\":\"correction\",\"answer\":\"A helmet\"}";
        mvc.perform(put(API+"/"+id).with(csrf()).contentType(APPLICATION_JSON).content(changed))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sources").isEmpty());
        var baseline = new NotebookAssistant.Answer("insufficient",List.of());
        assertThat(feedback.apply("alice",old,baseline)).isSameAs(baseline);
        mvc.perform(post(ASK).with(csrf()).contentType(APPLICATION_JSON).content(QUERY))
                .andExpect(jsonPath("$.correction.answer").value("A helmet"))
                .andExpect(jsonPath("$.findings").isEmpty());
        mvc.perform(delete(API+"/"+id).param("revision","2").with(csrf())).andExpect(status().isNoContent());
        mvc.perform(post(ASK).with(csrf()).contentType(APPLICATION_JSON).content(QUERY))
                .andExpect(jsonPath("$.correction").doesNotExist()).andExpect(jsonPath("$.status").value("insufficient"));
    }

    @Test
    void onlyExplicitSourcesAreRemovedWhenCorrectingAParaphrase() throws Exception {
        save();
        var saved = feedback.match("alice",QUESTION);
        String reworded = "What was my purchase?";
        when(matcher.paraphrase("alice",reworded)).thenReturn(saved);
        var applied = feedback.match("alice",reworded).orElseThrow();
        long newId = notes.create("alice", new CreateMemoryRequest("Later", "A helmet")).id();
        var baseline = new NotebookAssistant.Answer("answered", List.of(
                new NotebookAssistant.Finding("Sold",new NotebookAssistant.Citation(rejected,"Receipt","Sold")),
                new NotebookAssistant.Finding("A helmet",new NotebookAssistant.Citation(newId,"Later","A helmet"))));
        var answer = feedback.apply("alice",applied,baseline);
        assertThat(answer.findings()).extracting(f -> f.source().id()).containsExactly(linked,newId);
        assertThat(answer.correction().question()).isEqualTo(QUESTION);
        assertThat(feedback.match("alice","What did I sell?")).isEmpty();
        assertThat(feedback.apply("bob",applied,baseline)).isSameAs(baseline);
    }

    @Test
    void aWrittenCorrectionKeepsExtraCitationsButCannotRepeatAnObsoleteDraft() throws Exception {
        save();
        var match = feedback.match("alice", QUESTION).orElseThrow();
        long extra = notes.create("alice", new CreateMemoryRequest("Accessories", "Also a helmet.")).id();
        var original = new NotebookAssistant.Answer("answered", List.of(
                new NotebookAssistant.Finding("No bicycle found", new NotebookAssistant.Citation(
                        linked, "Receipt", "Purchased a red bicycle at 10% off.")),
                new NotebookAssistant.Finding("Only a helmet", new NotebookAssistant.Citation(
                        extra, "Accessories", "Also a helmet."))));
        var result = feedback.apply("alice", match, original);
        assertThat(result.correction().answer()).isEqualTo("A red bike");
        assertThat(result.findings()).extracting(NotebookAssistant.Finding::text)
                .containsExactly("Purchased a red bicycle at 10% off.", "Also a helmet.");
        assertThat(result.findings()).extracting(f -> f.source().id()).containsExactly(linked, extra);
        assertThat(original.findings().getFirst().text()).isEqualTo("No bicycle found");
    }

    @Test
    void editingOrDeletingAnyLinkedNotePreventsStaleReuse() throws Exception {
        long id = save();
        notes.update("alice",rejected,new CreateMemoryRequest("Revised","A new purchase."));
        assertThat(feedback.get("alice",id).stale()).isTrue();
        mvc.perform(post(ASK).with(csrf()).contentType(APPLICATION_JSON).content(QUERY))
                .andExpect(jsonPath("$.correction").doesNotExist());
        mvc.perform(put(API+"/"+id).with(csrf()).contentType(APPLICATION_JSON)
                .content(input(linked,rejected).replace("{", "{\"revision\":1,")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.stale").value(false));
        notes.delete("alice",linked);
        mvc.perform(get(API)).andExpect(jsonPath("$[0].sources").isEmpty()).andExpect(jsonPath("$[0].stale").value(true));
        mvc.perform(post(ASK).with(csrf()).contentType(APPLICATION_JSON).content(QUERY))
                .andExpect(jsonPath("$.correction").doesNotExist());
    }

    @Test
    void ownerScopeAppliesToPostListGetPutDeleteAndTheSourcePicker() throws Exception {
        long id = save();
        mvc.perform(get(API).with(user("bob"))).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get(API+"/"+id).with(user("bob"))).andExpect(status().isNotFound());
        mvc.perform(put(API+"/"+id).with(user("bob")).with(csrf()).contentType(APPLICATION_JSON)
                .content(input(linked,rejected))).andExpect(status().isNotFound());
        mvc.perform(delete(API+"/"+id).param("revision","1").with(user("bob")).with(csrf())).andExpect(status().isNotFound());
        mvc.perform(get(API+"/notes").param("q","%")).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(linked)).andExpect(jsonPath("$[0].hasImage").value(false));
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(input(linked,privateNote)))
                .andExpect(status().isConflict());
    }

    @Test
    void rejectsEmptyCorrectionsInvalidIdsAndAmbiguousSelections() throws Exception {
        for (var invalid : List.of(input(linked,linked),input(0,rejected),
                "{\"question\":\"Q\",\"kind\":\"correction\",\"reason\":\"No evidence\"}",
                "{\"question\":\"Q\",\"kind\":\"correction\",\"sourceIds\":[null]}")) {
            mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(invalid))
                    .andExpect(status().isBadRequest());
        }
        assertThat(feedback.list("alice")).isEmpty();
    }

    @Test
    void twoNewEditorsCannotOverwriteEachOtherOrDeleteANewerRevision() throws Exception {
        long id = save();
        String other = input(linked,rejected).replace("A red bike", "Another answer");
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(other))
                .andExpect(status().isConflict());
        mvc.perform(put(API+"/"+id).with(csrf()).contentType(APPLICATION_JSON).content(other))
                .andExpect(status().isConflict());
        mvc.perform(delete(API+"/"+id).param("revision","2").with(csrf()))
                .andExpect(status().isConflict());
        assertThat(feedback.get("alice",id).answer()).isEqualTo("A red bike");
    }

    @Test
    void anOldOpenEditorCannotAcceptAnEditedNoteOrOverwriteAnotherDevice() throws Exception {
        long id = save();
        String edit = """
                {"question":"What did I order?","kind":"correction","sourceIds":[%d],"rejectedIds":[%d],
                 "sourceVersions":{"%d":0,"%d":0},"revision":1}
                """.formatted(linked,rejected,linked,rejected);
        mvc.perform(put(API+"/"+id).with(csrf()).contentType(APPLICATION_JSON).content(edit))
                .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2));
        mvc.perform(put(API+"/"+id).with(csrf()).contentType(APPLICATION_JSON).content(edit))
                .andExpect(status().isConflict());
        notes.update("alice",linked,new CreateMemoryRequest("New receipt","Ordered three cameras."));
        mvc.perform(put(API+"/"+id).with(csrf()).contentType(APPLICATION_JSON)
                .content(edit.replace("\"revision\":1","\"revision\":2"))).andExpect(status().isConflict());
    }

    @Test
    void helpfulOnlyRecordsNeverTriggerEmbeddingOrReweightUnrelatedQueries() throws Exception {
        String vote = "{\"question\":\"A question\",\"kind\":\"helpful\"}";
        mvc.perform(post(API).with(csrf()).contentType(APPLICATION_JSON).content(vote)).andExpect(status().isOk());
        assertThat(feedback.match("alice","An unrelated question")).isEmpty();
        verifyNoInteractions(matcher);
    }

    @Test
    void onlyAValidAffirmativeIntentVerdictAllowsReuse() {
        var chat = mock(ChatModel.class);
        var semantic = new FeedbackMatcher(null,chat,json,index,"embed","local");
        for (String token : List.of("SAME","\"DIFFERENT\"","\"SAME\" extra","\"SAME\"")) {
            when(chat.call(any(Prompt.class))).thenReturn(new ChatResponse(List.of(new Generation(new AssistantMessage(token)))));
            assertThat(semantic.equivalent("What did I order?", "What was my purchase?"))
                    .isEqualTo(token.equals("\"SAME\""));
        }
        when(chat.call(any(Prompt.class))).thenThrow(new IllegalStateException());
        assertThat(semantic.equivalent("What did I order?", "What did I sell?")).isFalse();
    }
}
