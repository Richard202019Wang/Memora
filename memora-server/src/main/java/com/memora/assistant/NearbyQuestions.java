package com.memora.assistant;

import com.memora.account.Accounts;
import com.memora.memory.NearbyPlaces;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** The spatial scope is explicit. Normal notebook questions never inherit a board or map filter. */
@RestController
class NearbyQuestions {
    private final Accounts accounts;
    private final NearbyPlaces places;
    private final NotebookAssistant assistant;

    NearbyQuestions(Accounts accounts, NearbyPlaces places, NotebookAssistant assistant) {
        this.accounts=accounts;
        this.places=places;
        this.assistant=assistant;
    }

    record Request(@NotNull NearbyPlaces.Area area, @Valid @NotNull AssistantController.Question input) {}
    record Answer(String status,List<NotebookAssistant.Finding> findings) {}

    @PostMapping("/api/v1/places/ask")
    Answer ask(Authentication auth, @Valid @RequestBody Request request) {
        String owner = accounts.requireUsername(auth);
        var ids=places.within(owner,request.area).stream().map(NearbyPlaces.Place::memoryId).collect(Collectors.toSet());
        var answer=assistant.nearby(owner,request.input.question().strip(),request.input.language(),ids);
        return new Answer(answer.status(),answer.findings().stream().filter(f->ids.contains(f.source().id())).toList());
    }
}
