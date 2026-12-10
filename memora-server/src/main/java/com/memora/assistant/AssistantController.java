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
    private final Accounts accounts;
    private final NotebookAssistant assistant;

    private final org.springframework.jdbc.core.simple.JdbcClient db;
    record Caption(long id, String title, String photoDescription, String alternateLanguage,
                   String alternateTitle, String alternateDescription) {}
    record Reply(String status, java.util.List<NotebookAssistant.Finding> findings,
                 @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
                 java.util.Map<Long, Caption> captions) {}

    AssistantController(Accounts accounts, NotebookAssistant assistant, org.springframework.jdbc.core.simple.JdbcClient db) {
        this.db = db;
        this.accounts = accounts;
        this.assistant = assistant;
    }

    @PostMapping
    Reply ask(Authentication auth, @Valid @RequestBody Question input) {
        String owner = accounts.requireUsername(auth);
        var answer = assistant.ask(owner, input.question().strip(), input.language());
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
