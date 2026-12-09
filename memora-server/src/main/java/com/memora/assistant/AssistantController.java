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

    AssistantController(Accounts accounts, NotebookAssistant assistant) {
        this.accounts = accounts;
        this.assistant = assistant;
    }

    @PostMapping
    NotebookAssistant.Answer ask(Authentication auth, @Valid @RequestBody Question input) {
        return assistant.ask(accounts.requireUsername(auth), input.question().strip(), input.language());
    }
}
