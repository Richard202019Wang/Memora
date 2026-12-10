package com.memora.assistant;

import com.memora.account.Accounts;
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
    record Question(@NotBlank @Size(max=500) String question, @NotNull @Pattern(regexp="en|zh") String language) {}
    private final ChatWarmup warmup;
    private final tools.jackson.databind.ObjectMapper json;
    private final Accounts accounts;
    private final NotebookAssistant assistant;

    private final org.springframework.jdbc.core.simple.JdbcClient db;
    record Caption(long id, String title, String photoDescription, String alternateLanguage,
                   String alternateTitle, String alternateDescription) {}
    record Reply(String status, java.util.List<NotebookAssistant.Finding> findings,
                 @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
                 java.util.Map<Long, Caption> captions) {}

    AssistantController(Accounts accounts, NotebookAssistant assistant, org.springframework.jdbc.core.simple.JdbcClient db,
                        ChatWarmup warmup, tools.jackson.databind.ObjectMapper json) {
        this.warmup = warmup;
        this.json = json;
        this.db = db;
        this.accounts = accounts;
        this.assistant = assistant;
    }

    @PostMapping("/warmup")
    @ResponseStatus(org.springframework.http.HttpStatus.ACCEPTED)
    void warmup(Authentication auth) {
        accounts.requireUsername(auth);
        warmup.start();
    }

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
                public void sources(java.util.List<NotebookAssistant.HitView> hits) { send.accept("sources", hits); }
                public void draft(String text) { send.accept("draft", text); }
                public void finding(NotebookAssistant.Finding finding) { send.accept("finding", finding); }
            });
            send.accept("result", reply(owner, answer));
        } catch (org.springframework.web.server.ResponseStatusException e) {
            send.accept("error", e.getStatusCode().value());
        }
    }

    @PostMapping
    Reply ask(Authentication auth, @Valid @RequestBody Question input) {
        String owner = accounts.requireUsername(auth);
        var answer = assistant.ask(owner, input.question().strip(), input.language());
        return reply(owner, answer);
    }

    private Reply reply(String owner, NotebookAssistant.Answer answer) {
        var captions = new java.util.HashMap<Long, Caption>();
        if (!answer.findings().isEmpty()) {
            var ids = answer.findings().stream().map(f -> f.source().id()).toList();
            db.sql("""
                    SELECT id,title,photo_description,alternate_language,alternate_title,alternate_description
                    FROM memories WHERE owner_name=:owner AND id IN (:ids) AND alternate_language<>''
                    """).param("owner", owner).param("ids", ids).query((r, n) -> new Caption(r.getLong(1), r.getString(2),
                    r.getString(3), r.getString(4), r.getString(5), r.getString(6))).list()
                    .forEach(caption -> captions.put(caption.id(), caption));
        }
        return new Reply(answer.status(), answer.findings(), captions);
    }
}
