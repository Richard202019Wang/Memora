package com.memora.assistant;

import com.memora.account.Accounts;
import com.memora.ops.LocalTracing;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/assistant")
class AssistantController {
    record Question(@NotBlank @Size(max=500) String question, @NotNull @Pattern(regexp="en|zh") String language, Boolean scanAll) {}
    private final tools.jackson.databind.ObjectMapper json;
    private final Accounts accounts;
    private final NotebookAssistant assistant;

    private final org.springframework.jdbc.core.simple.JdbcClient db;
    record Caption(long id, String title, String photoDescription, String alternateLanguage,
                   String alternateTitle, String alternateDescription) {}
    record Reply(String status, java.util.List<NotebookAssistant.Finding> findings,
                 @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
                 java.util.Map<Long, Caption> captions,
                 @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                 AnswerFeedback.Correction correction,
                 @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
                 java.util.Map<Long, Long> sourceVersions) {}

    AssistantController(Accounts accounts, NotebookAssistant assistant, org.springframework.jdbc.core.simple.JdbcClient db,
                        tools.jackson.databind.ObjectMapper json) {
        this.json = json;
        this.db = db;
        this.accounts = accounts;
        this.assistant = assistant;
    }

    @GetMapping("/readiness/{id}")
    org.springframework.http.ResponseEntity<java.util.Map<String,String>> readiness(Authentication auth, @PathVariable long id) {
        var result = db.sql("""
                SELECT CASE WHEN m.analysis_status='failed' THEN 'failed'
                            WHEN m.analysis_status='pending' OR count(c.memory_id)=0
                              OR count(c.answer_lines)<count(c.memory_id) THEN 'preparing'
                            ELSE 'ready' END
                FROM memories m LEFT JOIN note_chunks c ON c.memory_id=m.id AND c.model=:model
                WHERE m.id=:id AND m.owner_name=:owner GROUP BY m.id,m.analysis_status
                """).param("id",id).param("owner",accounts.requireUsername(auth)).param("model",embeddingModel)
                .query(String.class).optional().map(status -> java.util.Map.of("status",status));
        return org.springframework.http.ResponseEntity.of(result);
    }

    @org.springframework.beans.factory.annotation.Value("${spring.ai.ollama.embedding.model:qwen3-embedding:0.6b}")
    private String embeddingModel;

    @PostMapping(value="/stream", produces="application/x-ndjson")
    void stream(Authentication auth, @Valid @RequestBody Question input,
                jakarta.servlet.http.HttpServletResponse response) throws java.io.IOException {
        String owner = accounts.requireUsername(auth);
        response.setContentType("application/x-ndjson");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Cache-Control", "no-store");
        var out = response.getOutputStream();
        java.util.function.BiConsumer<String,Object> send = (event, data) -> {
            try {
                out.write(json.writeValueAsBytes(java.util.Map.of("event", event, "data", data)));
                out.write('\n');
                out.flush();
            } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); }
        };
        try {
            var answer = assistant.ask(owner, input.question().strip(), input.language(), new NotebookAssistant.Progress() {
                public void passage(NotebookAssistant.Citation source) { send.accept("passage", source); }
                public void draft(String text) { send.accept("draft", text); }
                public void reviewed(int passages) { send.accept("reviewed", passages); }
                public void finding(NotebookAssistant.Finding finding) { send.accept("finding", finding); }
            }, Boolean.TRUE.equals(input.scanAll()));
            send.accept("result", reply(owner, input.question(), answer));
        } catch (org.springframework.web.server.ResponseStatusException e) {
            LocalTracing.streamError(e.getStatusCode().value());
            send.accept("error", e.getStatusCode().value());
        }
    }

    @PostMapping
    Reply ask(Authentication auth, @Valid @RequestBody Question input) {
        String owner = accounts.requireUsername(auth);
        var answer = assistant.ask(owner, input.question().strip(), input.language(), null, Boolean.TRUE.equals(input.scanAll()));
        return reply(owner, input.question(), answer);
    }

    private Reply reply(String owner, String question, NotebookAssistant.Answer answer) {
        var captions = new java.util.HashMap<Long, Caption>();
        var versions = new java.util.HashMap<Long, Long>();
        if (!answer.findings().isEmpty()) {
            var located = answer.findings().stream().filter(f -> f.source().origin()!=null)
                    .map(f -> f.source().id()).collect(java.util.stream.Collectors.toSet());
            var ids = answer.findings().stream().map(f -> f.source().id()).toList();
            db.sql("""
                    SELECT id,title,photo_description,alternate_language,alternate_title,alternate_description,content_revision
                    FROM memories WHERE owner_name=:owner AND id IN (:ids)
                    """).param("owner", owner).param("ids", ids).query(r -> {
                        long id = r.getLong(1);
                        versions.put(id, r.getLong(7));
                        if (!located.contains(id) && !r.getString(4).isEmpty()) captions.put(id, new Caption(id, r.getString(2),
                                r.getString(3), r.getString(4), r.getString(5), r.getString(6)));
                    });
        }
        return new Reply(displayStatus(owner, question, answer), answer.findings(), captions, answer.correction(), versions);
    }

    // Legacy UI messages are computed only after the final facts and citations are fixed.
    private String displayStatus(String owner, String question, NotebookAssistant.Answer answer) {
        if (answer.correction() != null || answer.status().equals("indexing")) return answer.status();
        if (NameRecall.needsSubject(question)) return "needSubject";
        if (answer.findings().size() > 1 && NameRecall.asksForOneName(question)) return "multipleNames";
        if (!answer.status().equals("insufficient")) return answer.status();
        if (PhotoLookup.subject(question).isPresent() && db.sql("""
                SELECT count(*) > 0 AND bool_and(analysis_status = 'pending')
                FROM memories WHERE owner_name=? AND image_type IS NOT NULL
                """).param(owner).query(Boolean.class).single()) return "photoPending";
        return answer.status();
    }
}
